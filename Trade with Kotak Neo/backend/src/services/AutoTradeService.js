const axios = require("axios");
const fs = require("fs");
const path = require("path");
const scripMaster = require("./ScripMasterService");
const { getProxyAgent } = require("../utils/proxy");
const scriptService = require("./ScriptService");
const pineInterpreter = require("./PineInterpreter");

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
    const strategyName = strategy.strategyName || "Standard ALMA";
    
    // 1. Fetch script from ScriptService
    const scripts = scriptService.getScripts();
    const script = scripts.find(s => s.name === strategyName || s.id === strategyName || s.id === `custom:${strategyName}`);
    
    if (!script) {
      console.warn(`⚠️ Strategy script not found: ${strategyName}. Using fallback logic.`);
      return this.fallbackCheckSignal(symbol, closedCandle, history, strategy, session);
    }

    try {
      // 2. Run interpreter on current history
      const results = pineInterpreter.run(script.code, history, 100000, strategy.quantity);
      
      const currentPosition = this.botPositions.get(symbol); // 'BUY', 'SELL', or null
      const interpreterTrades = results.trades || [];
      const lastTrade = interpreterTrades[interpreterTrades.length - 1];
      
      let desiredState = null;
      if (lastTrade && !lastTrade.exitTime) {
        desiredState = lastTrade.side; // 'BUY' or 'SELL'
      }

      // 3. Synchronization Logic
      if (desiredState !== currentPosition) {
        console.log(`🤖 Strategy ${strategyName} for ${symbol}: State Change ${currentPosition || 'NONE'} -> ${desiredState || 'NONE'}`);
        
        if (currentPosition) {
          const exitSide = currentPosition === 'BUY' ? 'S' : 'B';
          console.log(`🔄 EXITING ${currentPosition} for ${symbol}`);
          await this.executeTrade(symbol, exitSide, strategy.quantity, session);
          this.botPositions.set(symbol, null);
        }

        if (desiredState) {
          const entrySide = desiredState === 'BUY' ? 'B' : 'S';
          console.log(`🎯 ENTERING ${desiredState} for ${symbol}`);
          await this.executeTrade(symbol, entrySide, strategy.quantity, session);
          this.botPositions.set(symbol, desiredState);
        }
      }
    } catch (e) {
      console.error(`❌ Pine Interpreter Error in AutoTradeService:`, e);
    }
  }

  async fallbackCheckSignal(symbol, closedCandle, history, strategy, session) {
    const strategyName = strategy.strategyName || "Standard ALMA";
    const currentPosition = this.botPositions.get(symbol);

    if (strategyName === "Fisher") {
      const fisherData = this.calculateFisherTransform(history);
      if (!fisherData) return;
      const { fisher, trigger } = fisherData;

      const prevFisherData = this.calculateFisherTransform(history.slice(0, -1));
      if (!prevFisherData) return;

      const isCrossedUp = fisher > trigger && prevFisherData.fisher <= prevFisherData.trigger;
      const isCrossedDown = fisher < trigger && prevFisherData.fisher >= prevFisherData.trigger;

      if (isCrossedUp) {
        if (currentPosition === "SELL") {
          await this.executeTrade(symbol, "B", strategy.quantity, session);
          await this.executeTrade(symbol, "B", strategy.quantity, session);
          this.botPositions.set(symbol, "BUY");
        } else if (!currentPosition) {
          await this.executeTrade(symbol, "B", strategy.quantity, session);
          this.botPositions.set(symbol, "BUY");
        }
      } else if (isCrossedDown) {
        if (currentPosition === "BUY") {
          await this.executeTrade(symbol, "S", strategy.quantity, session);
          await this.executeTrade(symbol, "S", strategy.quantity, session);
          this.botPositions.set(symbol, "SELL");
        } else if (!currentPosition) {
          await this.executeTrade(symbol, "S", strategy.quantity, session);
          this.botPositions.set(symbol, "SELL");
        }
      }
    }
  }

  async executeTrade(symbol, side, quantity, session, exchangeInput = "nse_cm") {
    try {
      const httpsAgent = getProxyAgent();
      const { baseUrl, token, sid } = session;
      const cleanBaseUrl = baseUrl.startsWith("http") ? baseUrl : `https://${baseUrl}`;

      const segmentMap = {
        NSE: "nse_cm",
        NFO: "nse_fo",
        NSE_FO: "nse_fo",
        BSE: "bse_cm",
        BSE_FO: "bse_fo",
      };
      const exchange = segmentMap[exchangeInput.toUpperCase()] || exchangeInput.toLowerCase();

      let finalSymbol = symbol.trim();
      if (exchange.endsWith("_cm") && !finalSymbol.includes("-") && !finalSymbol.includes("_")) {
        finalSymbol = `${finalSymbol}-EQ`;
      }

      const jData = {
        am: "NO", dq: "0", es: exchange, mp: "0", pc: "MIS", pf: "N", pr: "0", pt: "MKT",
        qt: String(quantity), rt: "DAY", tp: "0", ts: finalSymbol, tt: side, lat: "LTP",
      };

      const body = `jData=${encodeURIComponent(JSON.stringify(jData))}`;
      const headers = {
        Auth: token, Sid: sid, sid: sid, token: token, "neo-fin-key": "neotradeapi",
        "Content-Type": "application/x-www-form-urlencoded", accept: "application/json",
      };

      const response = await axios.post(`${cleanBaseUrl}/quick/order/rule/ms/place`, body, { httpsAgent, headers });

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

      return tradeRecord;
    } catch (err) {
      console.error(`❌ Auto-Trade Execution Failed for ${symbol}:`, err.message);
    }
  }

  getHistory() { return this.history; }
  getStats() {
    return {
      activeCount: this.activeStrategies.size,
      totalTrades: this.history.length,
      successCount: this.history.filter((h) => h.status === "SUCCESS").length,
    };
  }
}

module.exports = new AutoTradeService();
