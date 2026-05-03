const axios = require("axios");
const fs = require("fs");
const path = require("path");
const scripMaster = require("./ScripMasterService");
const { getProxyAgent } = require("../utils/proxy");

class AutoTradeService {
  constructor() {
    this.activeStrategies = new Map(); // symbol -> strategy config
    this.botPositions = new Map(); // symbol -> 'BUY' | 'SELL' | null
    this.strategyStates = new Map(); // symbol -> { inTrade, dailyTrades, initialRange, trailingActive, etc }
    this.history = [];
    this.candles = new Map(); // symbol -> array of candles
    this.historyFile = path.join(__dirname, "../../data/trade_history.json");
    this.ensureDataDir();
    this.loadHistory();
  }

  ensureDataDir() {
    const dir = path.join(__dirname, "../../data");
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);
  }

  loadHistory() {
    try {
      if (fs.existsSync(this.historyFile)) {
        this.history = JSON.parse(fs.readFileSync(this.historyFile, "utf8"));
      }
    } catch (e) {
      console.error("Failed to load trade history", e);
    }
  }

  saveHistory() {
    try {
      fs.writeFileSync(this.historyFile, JSON.stringify(this.history, null, 2));
    } catch (e) {
      console.error("Failed to save trade history", e);
    }
  }

  toggleStrategy(symbol, config) {
    if (config.enabled) {
      this.activeStrategies.set(symbol, config);
      console.log(`🤖 Auto-Trade ENABLED for ${symbol}`);
    } else {
      this.activeStrategies.delete(symbol);
      console.log(`🤖 Auto-Trade DISABLED for ${symbol}`);
    }
  }

  // ALMA Calculation (same as frontend)
  calculateALMA(data, windowSize = 9, offset = 0.85, sigma = 6) {
    if (data.length < windowSize) return null;
    const m = Math.floor(offset * (windowSize - 1));
    const s = windowSize / sigma;
    const weights = [];
    let weightSum = 0;
    for (let i = 0; i < windowSize; i++) {
      const w = Math.exp(-((i - m) ** 2) / (2 * s * s));
      weights.push(w);
      weightSum += w;
    }
    let sum = 0;
    for (let j = 0; j < windowSize; j++) {
      sum += data[data.length - 1 - (windowSize - 1 - j)].close * weights[j];
    }
    return sum / weightSum;
  }

  calculateSMMA(data, period) {
    if (data.length < period) return null;
    let smmas = [];
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      if (i < period - 1) {
        sum += data[i].close;
        smmas.push(null);
        continue;
      }
      if (i === period - 1) {
        sum += data[i].close;
        smmas.push(sum / period);
        continue;
      }
      const prevSMMA = smmas[i - 1];
      smmas.push((prevSMMA * (period - 1) + data[i].close) / period);
    }
    return smmas[smmas.length - 1];
  }

  calculateDoubleSMA(data, length = 5, smoothingLength = 5, source = "close") {
    if (data.length < length + smoothingLength) return null;

    // Step 1: Calculate first SMA
    let firstSMAs = [];
    for (let i = length - 1; i < data.length; i++) {
      const window = data.slice(i - length + 1, i + 1);
      const sum = window.reduce((a, b) => a + (b[source] || b.close), 0);
      firstSMAs.push({ time: data[i].time, value: sum / length });
    }

    if (firstSMAs.length < smoothingLength) return null;

    // Step 2: Calculate SMA of the first SMA
    const window = firstSMAs.slice(-smoothingLength);
    const sum = window.reduce((a, b) => a + b.value, 0);
    return sum / smoothingLength;
  }

  calculateAlligatorTeeth(history) {
    // Teeth line (Red) is SMMA(8) shifted 5 periods
    // In live context, 'current' teeth is SMMA(8) from 5 bars ago
    if (history.length < 8 + 5) return null;
    const historicalData = history.slice(0, -5); // Go back 5 bars
    return this.calculateSMMA(historicalData, 8);
  }

  calculateFisherTransform(data, length = 9) {
    if (data.length < length + 1) return null;

    let values = [];
    let fishers = [];

    // We need to calculate sequentially to maintain the EMA-like state of Value and Fisher
    for (let i = 0; i < data.length; i++) {
      if (i < length - 1) {
        values.push(0);
        fishers.push(0);
        continue;
      }

      const window = data.slice(i - length + 1, i + 1);
      const high = Math.max(...window.map((d) => d.high));
      const low = Math.min(...window.map((d) => d.low));
      const price = (data[i].high + data[i].low) / 2;

      let val =
        0.33 * 2 * ((price - low) / Math.max(high - low, 0.00001) - 0.5) +
        0.67 * (values[i - 1] || 0);
      if (val > 0.99) val = 0.999;
      if (val < -0.99) val = -0.999;
      values.push(val);

      const fish =
        0.5 * Math.log((1 + val) / (1 - val)) + 0.5 * (fishers[i - 1] || 0);
      fishers.push(fish);
    }

    return {
      fisher: fishers[fishers.length - 1],
      trigger: fishers[fishers.length - 2],
    };
  }

  calculateEMA(data, period) {
    if (data.length < period) return null;
    const k = 2 / (period + 1);
    let ema = data[0].close;
    for (let i = 1; i < data.length; i++) {
      ema = (data[i].close - ema) * k + ema;
    }
    return ema;
  }

  calculateVWAP(data) {
    if (data.length === 0) return null;
    let totalValue = 0;
    let totalVolume = 0;
    for (const candle of data) {
      const avgPrice = (candle.high + candle.low + candle.close) / 3;
      totalValue += avgPrice * (candle.volume || 1);
      totalVolume += candle.volume || 1;
    }
    return totalValue / totalVolume;
  }

  async getATMStrike(symbol, ltp, side) {
    // Round to nearest 50/100 based on index
    const strikeGap = symbol.includes("BANK") ? 100 : 50;
    const atmStrike = Math.round(ltp / strikeGap) * strikeGap;
    const type = side === "B" ? "CE" : "PE";
    
    // Search for the symbol in FO segment
    // We need current month/expiry. Simplest search for demo.
    const query = `${symbol} ${atmStrike} ${type}`;
    const results = await scripMaster.search(query);
    const foResult = results.find(r => r.segment === "NFO" && r.symbol.includes(type));
    return foResult || null;
  }

  getTimeframeSeconds(tf) {
    if (!tf) return 60;
    const value = parseInt(tf) || 1;
    const unit = tf.replace(/[0-9]/g, "") || "m";
    switch (unit) {
      case "m":
        return value * 60;
      case "h":
        return value * 3600;
      case "d":
      case "D":
        return 24 * 3600;
      default:
        return 60;
    }
  }

  async processTick(symbol, tick, session) {
    const strategy = this.activeStrategies.get(symbol);
    if (!strategy) return;

    // Timeframe-based candle formation
    const timeframeSeconds = this.getTimeframeSeconds(strategy.timeframe);
    const roundedTime =
      Math.floor(Date.now() / 1000 / timeframeSeconds) * timeframeSeconds;

    let symbolCandles = this.candles.get(symbol) || [];
    let lastCandle = symbolCandles[symbolCandles.length - 1];

    if (!lastCandle || roundedTime > lastCandle.time) {
      // NEW CANDLE FORMING -> PREVIOUS CANDLE JUST CLOSED
      if (lastCandle) {
        await this.checkSignal(
          symbol,
          lastCandle,
          symbolCandles,
          strategy,
          session,
        );
      }

      const newCandle = {
        time: roundedTime,
        open: tick.price,
        high: tick.price,
        low: tick.price,
        close: tick.price,
        volume: tick.volume || 0,
      };
      symbolCandles.push(newCandle);
      if (symbolCandles.length > 500) symbolCandles.shift(); 
    } else {
      // UPDATE CURRENT CANDLE
      lastCandle.high = Math.max(lastCandle.high, tick.price);
      lastCandle.low = Math.min(lastCandle.low, tick.price);
      lastCandle.close = tick.price;
      lastCandle.volume += (tick.volume || 0);
    }
    this.candles.set(symbol, symbolCandles);

    // Safety Check: Close at 3:10 PM
    const now = new Date();
    const currentTime = now.getHours() * 100 + now.getMinutes();
    if (currentTime >= 1510) {
      const currentPos = this.botPositions.get(symbol);
      if (currentPos) {
        console.log(`⏰ SAFETY EXIT: 3:10 PM for ${symbol}`);
        await this.executeTrade(symbol, currentPos === 'BUY' ? 'S' : 'B', strategy.quantity, session);
        this.botPositions.set(symbol, null);
      }
    }
  }

  async checkSignal(symbol, closedCandle, history, strategy, session) {
    const strategyName = strategy.strategyName || "ALMA";
    let indicatorValue = null;

    if (strategyName === "Alligator") {
      indicatorValue = this.calculateAlligatorTeeth(history);
    } else {
      indicatorValue = this.calculateALMA(history);
    }

    if (!indicatorValue) return;

    const currentPosition = this.botPositions.get(symbol);

    if (strategyName === "Pankaj ALMA") {
      const alma = this.calculateALMA(history);
      const teeth = this.calculateAlligatorTeeth(history);
      if (!alma || !teeth) return;

      const crossedUp = closedCandle.open < alma && closedCandle.close > alma;
      const crossedDown = closedCandle.open > alma && closedCandle.close < alma;

      const currentPosition = this.botPositions.get(symbol);

      if (currentPosition === "BUY") {
        if (crossedDown) {
          console.log(`🔄 EXIT BUY for ${symbol} (ALMA Cross Down)`);
          await this.executeTrade(symbol, "S", strategy.quantity, session);
          this.botPositions.set(symbol, null);

          // Reversal Logic: If trend filter allows, enter opposite trade
          if (closedCandle.close < teeth) {
            console.log(
              `🔄 REVERSAL: ENTER SELL for ${symbol} (Price below Teeth)`,
            );
            await this.executeTrade(symbol, "S", strategy.quantity, session);
            this.botPositions.set(symbol, "SELL");
          }
        }
      } else if (currentPosition === "SELL") {
        if (crossedUp) {
          console.log(`🔄 EXIT SELL for ${symbol} (ALMA Cross Up)`);
          await this.executeTrade(symbol, "B", strategy.quantity, session);
          this.botPositions.set(symbol, null);

          // Reversal Logic: If trend filter allows, enter opposite trade
          if (closedCandle.close > teeth) {
            console.log(
              `🔄 REVERSAL: ENTER BUY for ${symbol} (Price above Teeth)`,
            );
            await this.executeTrade(symbol, "B", strategy.quantity, session);
            this.botPositions.set(symbol, "BUY");
          }
        }
      } else {
        // Entry Conditions
        if (crossedUp && closedCandle.close > teeth) {
          console.log(`🎯 ENTRY BUY for ${symbol} (Cross Up & Price > Teeth)`);
          await this.executeTrade(symbol, "B", strategy.quantity, session);
          this.botPositions.set(symbol, "BUY");
        } else if (crossedDown && closedCandle.close < teeth) {
          console.log(
            `🎯 ENTRY SELL for ${symbol} (Cross Down & Price < Teeth)`,
          );
          await this.executeTrade(symbol, "S", strategy.quantity, session);
          this.botPositions.set(symbol, "SELL");
        }
      }
      return;
    } else if (strategyName === "Fisher") {
      const fisherData = this.calculateFisherTransform(history);
      if (!fisherData) return;
      const { fisher, trigger } = fisherData;

      const prevFisherData = this.calculateFisherTransform(
        history.slice(0, -1),
      );
      if (!prevFisherData) return;

      const isCrossedUp =
        fisher > trigger && prevFisherData.fisher <= prevFisherData.trigger;
      const isCrossedDown =
        fisher < trigger && prevFisherData.fisher >= prevFisherData.trigger;

      if (isCrossedUp) {
        if (currentPosition === "SELL") {
          console.log(
            `🔄 REVERSAL: EXIT SELL -> ENTER BUY for ${symbol} (Fisher Cross Up)`,
          );
          await this.executeTrade(symbol, "B", strategy.quantity, session);
          await this.executeTrade(symbol, "B", strategy.quantity, session);
          this.botPositions.set(symbol, "BUY");
        } else if (!currentPosition) {
          console.log(`🎯 ENTRY BUY for ${symbol} (Fisher Cross Up)`);
          await this.executeTrade(symbol, "B", strategy.quantity, session);
          this.botPositions.set(symbol, "BUY");
        }
      } else if (isCrossedDown) {
        if (currentPosition === "BUY") {
          console.log(
            `🔄 REVERSAL: EXIT BUY -> ENTER SELL for ${symbol} (Fisher Cross Down)`,
          );
          await this.executeTrade(symbol, "S", strategy.quantity, session);
          await this.executeTrade(symbol, "S", strategy.quantity, session);
          this.botPositions.set(symbol, "SELL");
        } else if (!currentPosition) {
          console.log(`🎯 ENTRY SELL for ${symbol} (Fisher Cross Down)`);
          await this.executeTrade(symbol, "S", strategy.quantity, session);
          this.botPositions.set(symbol, "SELL");
        }
      }
      return;
    } else if (strategyName === "Trend Follower") {
      // Setup 1: Nifty/Bank Nifty (Trend Follower)
      const now = new Date();
      const currentTime = now.getHours() * 100 + now.getMinutes();
      
      // Wait State: Before 9:20 AM
      if (currentTime < 920) return;

      let state = this.strategyStates.get(symbol) || { inTrade: false, dailyTrades: 0, trailingActive: false };
      
      // Max Trades Check
      if (state.dailyTrades >= 3 && !state.inTrade) return;

      const vwap = this.calculateVWAP(history);
      const ema9 = this.calculateEMA(history, 9);
      const ema21 = this.calculateEMA(history, 21);

      if (!vwap || !ema9 || !ema21) return;

      if (!state.inTrade) {
        // Entry State
        const buySignal = closedCandle.close > vwap && ema9 > ema21;
        const sellSignal = closedCandle.close < vwap && ema9 < ema21;

        if (buySignal || sellSignal) {
          const side = buySignal ? "B" : "S";
          console.log(`🎯 TREND ENTRY for ${symbol}: ${side}`);
          
          // ATM Strike Selection
          const option = await this.getATMStrike(symbol, closedCandle.close, side);
          const tradeSymbol = option ? option.symbol : symbol;
          const exchange = option ? option.segment : "nse_cm";

          await this.executeTrade(tradeSymbol, side, strategy.quantity, session, exchange);
          
          this.botPositions.set(symbol, buySignal ? "BUY" : "SELL");
          this.strategyStates.set(symbol, {
            ...state,
            inTrade: true,
            entryPrice: closedCandle.close,
            entryTime: now,
            tradeSymbol: tradeSymbol,
            exchange: exchange,
            side: side,
            trailingActive: false,
            dailyTrades: state.dailyTrades + 1
          });
        }
      } else {
        // Monitor State
        const entryPrice = state.entryPrice;
        const currentPrice = closedCandle.close;
        const pnlPct = state.side === "B" 
          ? ((currentPrice - entryPrice) / entryPrice) * 100 
          : ((entryPrice - currentPrice) / entryPrice) * 100;

        // Target (20%) or SL (10%)
        if (pnlPct >= 20 || pnlPct <= -10) {
          console.log(`🔄 TREND EXIT for ${symbol}: ${pnlPct >= 20 ? "Target" : "Stop Loss"}`);
          await this.executeTrade(state.tradeSymbol, state.side === "B" ? "S" : "B", strategy.quantity, session, state.exchange);
          this.strategyStates.set(symbol, { ...state, inTrade: false });
          this.botPositions.set(symbol, null);
        }
        // Trailing SL: If 15% gain, SL at cost
        else if (pnlPct >= 15 && !state.trailingActive) {
          console.log(`📈 Trailing SL Activated for ${symbol}: SL at Cost`);
          this.strategyStates.set(symbol, { ...state, trailingActive: true });
        }
        // Check Trailing SL
        else if (state.trailingActive && pnlPct <= 0) {
          console.log(`🔄 TREND EXIT for ${symbol}: Trailing Stop Hit`);
          await this.executeTrade(state.tradeSymbol, state.side === "B" ? "S" : "B", strategy.quantity, session, state.exchange);
          this.strategyStates.set(symbol, { ...state, inTrade: false });
          this.botPositions.set(symbol, null);
        }
      }
      return;
    } else if (strategyName === "Volatility Breakout") {
      // Setup 2: Stocks (Volatility Breakout)
      const now = new Date();
      const currentTime = now.getHours() * 100 + now.getMinutes();

      let state = this.strategyStates.get(symbol) || { inTrade: false, dailyTrades: 0, rangeCalculated: false };

      // Identify High/Low of first 15 mins (9:15 - 9:30)
      if (currentTime >= 930 && !state.rangeCalculated) {
        const morningCandles = history.filter(c => {
          const d = new Date(c.time * 1000);
          const t = d.getHours() * 100 + d.getMinutes();
          return t >= 915 && t < 930;
        });

        if (morningCandles.length > 0) {
          const high = Math.max(...morningCandles.map(c => c.high));
          const low = Math.min(...morningCandles.map(c => c.low));
          console.log(`📏 Range Identified for ${symbol}: H=${high}, L=${low}`);
          this.strategyStates.set(symbol, { ...state, rangeCalculated: true, rangeHigh: high, rangeLow: low, rangeMid: (high + low) / 2 });
          state = this.strategyStates.get(symbol);
        }
      }

      if (!state.rangeCalculated || currentTime < 930) return;
      if (state.dailyTrades >= 3 && !state.inTrade) return;

      if (!state.inTrade) {
        // Entry Condition: Close > High && Volume > Avg(Prev 5)
        const prev5 = history.slice(-6, -1);
        const avgVol = prev5.reduce((a, b) => a + (b.volume || 0), 0) / 5;
        
        if (closedCandle.close > state.rangeHigh && closedCandle.volume > avgVol) {
          console.log(`🎯 BREAKOUT ENTRY for ${symbol}: Volume confirmed`);
          await this.executeTrade(symbol, "B", strategy.quantity, session);
          this.botPositions.set(symbol, "BUY");
          this.strategyStates.set(symbol, {
            ...state,
            inTrade: true,
            entryPrice: closedCandle.close,
            target: closedCandle.close * 1.015,
            sl: state.rangeMid,
            dailyTrades: state.dailyTrades + 1
          });
        }
      } else {
        // Monitor State
        const currentPrice = closedCandle.close;
        if (currentPrice >= state.target || currentPrice <= state.sl) {
          console.log(`🔄 BREAKOUT EXIT for ${symbol}: ${currentPrice >= state.target ? "Target" : "Stop Loss"}`);
          await this.executeTrade(symbol, "S", strategy.quantity, session);
          this.strategyStates.set(symbol, { ...state, inTrade: false });
          this.botPositions.set(symbol, null);
        }
      }
      return;
    } else if (strategyName === "SMA Band Reversal") {
      const sma1 = this.calculateDoubleSMA(history, 5, 5, "low");
      const sma2 = this.calculateDoubleSMA(history, 5, 5, "high");

      if (!sma1 || !sma2) return;

      const buySignal = closedCandle.open < sma1 && closedCandle.close > sma1;
      const sellSignal = closedCandle.open > sma2 && closedCandle.close < sma2;

      if (buySignal) {
        if (currentPosition === "SELL") {
          console.log(
            `🔄 REVERSAL: EXIT SELL -> ENTER BUY for ${symbol} (SMA Band Cross Up)`,
          );
          await this.executeTrade(symbol, "B", strategy.quantity, session);
          await this.executeTrade(symbol, "B", strategy.quantity, session);
          this.botPositions.set(symbol, "BUY");
        } else if (!currentPosition) {
          console.log(`🎯 ENTRY BUY for ${symbol} (SMA Band Cross Up)`);
          await this.executeTrade(symbol, "B", strategy.quantity, session);
          this.botPositions.set(symbol, "BUY");
        }
      } else if (sellSignal) {
        if (currentPosition === "BUY") {
          console.log(
            `🔄 REVERSAL: EXIT BUY -> ENTER SELL for ${symbol} (SMA Band Cross Down)`,
          );
          await this.executeTrade(symbol, "S", strategy.quantity, session);
          await this.executeTrade(symbol, "S", strategy.quantity, session);
          this.botPositions.set(symbol, "SELL");
        } else if (!currentPosition) {
          console.log(`🎯 ENTRY SELL for ${symbol} (SMA Band Cross Down)`);
          await this.executeTrade(symbol, "S", strategy.quantity, session);
          this.botPositions.set(symbol, "SELL");
        }
      }
      return;
    } else if (strategyName === "ALMA New" || strategyName === "Alligator") {
      let crossedUp, crossedDown;

      if (strategyName === "ALMA New") {
        const prevHistory = history.slice(0, -1);
        const prevAlma = this.calculateALMA(prevHistory);
        if (!prevAlma) return;

        const slopingUp = indicatorValue > prevAlma;
        const slopingDown = indicatorValue < prevAlma;
        const minBody = closedCandle.close * 0.0001;
        const strongBody =
          Math.abs(closedCandle.close - closedCandle.open) > minBody;
        const buyBuffer = indicatorValue * 1.0001;
        const sellBuffer = indicatorValue * 0.9999;

        crossedUp =
          closedCandle.open < indicatorValue &&
          closedCandle.close > buyBuffer &&
          slopingUp &&
          strongBody;
        crossedDown =
          closedCandle.open > indicatorValue &&
          closedCandle.close < sellBuffer &&
          slopingDown &&
          strongBody;
      } else {
        crossedUp =
          closedCandle.open < indicatorValue &&
          closedCandle.close > indicatorValue;
        crossedDown =
          closedCandle.open > indicatorValue &&
          closedCandle.close < indicatorValue;
      }

      if (crossedUp) {
        if (currentPosition === "SELL") {
          console.log(
            `🔄 REVERSAL SIGNAL for ${symbol} (${strategyName}): EXIT SELL -> ENTER BUY`,
          );
          await this.executeTrade(symbol, "B", strategy.quantity, session);
          await this.executeTrade(symbol, "B", strategy.quantity, session);
          this.botPositions.set(symbol, "BUY");
        } else if (!currentPosition) {
          console.log(`🎯 ENTRY SIGNAL for ${symbol} (${strategyName}): BUY`);
          await this.executeTrade(symbol, "B", strategy.quantity, session);
          this.botPositions.set(symbol, "BUY");
        }
      } else if (crossedDown) {
        if (currentPosition === "BUY") {
          console.log(
            `🔄 REVERSAL SIGNAL for ${symbol} (${strategyName}): EXIT BUY -> ENTER SELL`,
          );
          await this.executeTrade(symbol, "S", strategy.quantity, session);
          await this.executeTrade(symbol, "S", strategy.quantity, session);
          this.botPositions.set(symbol, "SELL");
        } else if (!currentPosition) {
          console.log(`🎯 ENTRY SIGNAL for ${symbol} (${strategyName}): SELL`);
          await this.executeTrade(symbol, "S", strategy.quantity, session);
          this.botPositions.set(symbol, "SELL");
        }
      }
    } else {
      const isOpenAbove = closedCandle.open > indicatorValue;
      const isCloseAbove = closedCandle.close > indicatorValue;
      const isOpenBelow = closedCandle.open < indicatorValue;
      const isCloseBelow = closedCandle.close < indicatorValue;

      if (isOpenAbove && isCloseAbove && !currentPosition) {
        await this.executeTrade(symbol, "B", strategy.quantity, session);
        this.botPositions.set(symbol, "BUY");
      } else if (isOpenBelow && isCloseBelow && !currentPosition) {
        await this.executeTrade(symbol, "S", strategy.quantity, session);
        this.botPositions.set(symbol, "SELL");
      } else if (currentPosition === "BUY" && isOpenBelow && isCloseBelow) {
        await this.executeTrade(symbol, "S", strategy.quantity, session);
        this.botPositions.set(symbol, null);
      } else if (currentPosition === "SELL" && isOpenAbove && isCloseAbove) {
        await this.executeTrade(symbol, "B", strategy.quantity, session);
        this.botPositions.set(symbol, null);
      }
    }
  }

  async executeTrade(symbol, side, quantity, session, exchangeInput = "nse_cm") {
    try {
      const httpsAgent = getProxyAgent();
      const { baseUrl, token, sid } = session;
      const cleanBaseUrl = baseUrl.startsWith("http")
        ? baseUrl
        : `https://${baseUrl}`;

      // Map segments to Kotak expectations
      // Map segments to Kotak expectations
      const segmentMap = {
        NSE: "nse_cm",
        NFO: "nse_fo",
        NSE_FO: "nse_fo",
        BSE: "bse_cm",
        BSE_FO: "bse_fo",
      };
      const exchange =
        segmentMap[exchangeInput.toUpperCase()] || exchangeInput.toLowerCase();

      // Auto-fix Equity symbols (add -EQ suffix if missing for CM segments)
      let finalSymbol = symbol.trim();
      if (exchange.endsWith("_cm") && !finalSymbol.includes("-") && !finalSymbol.includes("_")) {
        finalSymbol = `${finalSymbol}-EQ`;
      }

      const jData = {
        am: "NO",
        dq: "0",
        es: exchange,
        mp: "0",
        pc: "MIS",
        pf: "N",
        pr: "0",
        pt: "MKT",
        qt: String(quantity),
        rt: "DAY",
        tp: "0",
        ts: finalSymbol,
        tt: side,
        lat: "LTP",
      };

      const body = `jData=${encodeURIComponent(JSON.stringify(jData))}`;
      const headers = {
        Auth: token,
        Sid: sid,
        sid: sid,
        token: token,
        "neo-fin-key": "neotradeapi",
        "Content-Type": "application/x-www-form-urlencoded",
        accept: "application/json",
      };

      const response = await axios.post(
        `${cleanBaseUrl}/quick/order/rule/ms/place`,
        body,
        { httpsAgent, headers },
      );

      const tradeRecord = {
        id: Date.now(),
        time: new Date().toISOString(),
        symbol,
        side: side === "B" ? "BUY" : "SELL",
        quantity,
        price: jData.pr === "0" ? "MARKET" : jData.pr,
        status: response.data.stat === "Ok" ? "SUCCESS" : "FAILED",
        orderId: response.data.nOrdNo || "N/A",
        message: response.data.emsg || "Order Placed",
      };

      this.history.unshift(tradeRecord);
      if (this.history.length > 100) this.history.pop();
      this.saveHistory();

      // Emit to frontend if needed (handled in index.js)
      return tradeRecord;
    } catch (err) {
      console.error(
        `❌ Auto-Trade Execution Failed for ${symbol}:`,
        err.message,
      );
    }
  }

  getHistory() {
    return this.history;
  }

  getStats() {
    return {
      activeCount: this.activeStrategies.size,
      totalTrades: this.history.length,
      successCount: this.history.filter((h) => h.status === "SUCCESS").length,
    };
  }
}

module.exports = new AutoTradeService();
