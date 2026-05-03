const YahooFinance = require("yahoo-finance2").default;
const yahooFinance = new YahooFinance();

class BacktestService {
  constructor() {
    this.strategies = {
      ALMA: this.runALMA.bind(this),
      "Pankaj ALMA": this.runPankajAlma.bind(this),
      "ALMA New": this.runALMANew.bind(this),
      Alligator: this.runAlligator.bind(this),
      Fisher: this.runFisher.bind(this),
      "SMA Band Reversal": this.runSMABandReversal.bind(this),
      "Trend Follower": this.runTrendFollower.bind(this),
      "Volatility Breakout": this.runVolatilityBreakout.bind(this),
    };
  }

  // ALMA Calculation (Optimized)
  calculateALMA(data, window = 9, offset = 0.85, sigma = 6) {
    const m = Math.floor(offset * (window - 1));
    const s = window / sigma;
    let almaResults = [];

    // Pre-calculate Gaussian weights
    const weights = [];
    let weightSum = 0;
    for (let i = 0; i < window; i++) {
      const w = Math.exp(-((i - m) ** 2) / (2 * s * s));
      weights.push(w);
      weightSum += w;
    }

    for (let i = 0; i < data.length; i++) {
      if (i < window - 1) {
        almaResults.push(null);
        continue;
      }

      let sum = 0;
      for (let j = 0; j < window; j++) {
        sum += data[i - (window - 1 - j)].close * weights[j];
      }
      almaResults.push(sum / weightSum);
    }
    return almaResults;
  }

  calculateEMA(data, period) {
    const k = 2 / (period + 1);
    let results = new Array(data.length).fill(null);
    let ema = data[0].close;
    results[0] = ema;
    for (let i = 1; i < data.length; i++) {
      ema = (data[i].close - ema) * k + ema;
      results[i] = i >= period - 1 ? ema : null;
    }
    return results;
  }

  calculateVWAP(data) {
    let results = new Array(data.length).fill(null);
    let totalValue = 0;
    let totalVolume = 0;
    for (let i = 0; i < data.length; i++) {
      const avgPrice = (data[i].high + data[i].low + data[i].close) / 3;
      const vol = data[i].volume || 100; // Mock volume if missing
      totalValue += avgPrice * vol;
      totalVolume += vol;
      results[i] = totalValue / totalVolume;
    }
    return results;
  }

  // SMMA (Smoothed Moving Average)
  calculateSMMA(data, period) {
    let results = [];
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      if (i < period - 1) {
        sum += data[i].close;
        results.push(null);
        continue;
      }
      if (i === period - 1) {
        sum += data[i].close;
        results.push(sum / period);
        continue;
      }
      const prevSMMA = results[i - 1];
      const smma = (prevSMMA * (period - 1) + data[i].close) / period;
      results.push(smma);
    }
    return results;
  }

  calculateDoubleSMA(data, length = 5, smoothingLength = 5, source = "close") {
    let firstSMAs = new Array(data.length).fill(null);
    for (let i = length - 1; i < data.length; i++) {
      const window = data.slice(i - length + 1, i + 1);
      const sum = window.reduce((a, b) => a + (b[source] || b.close), 0);
      firstSMAs[i] = sum / length;
    }

    let results = new Array(data.length).fill(null);
    for (let i = length + smoothingLength - 2; i < data.length; i++) {
      const window = firstSMAs.slice(i - smoothingLength + 1, i + 1);
      if (window.some((v) => v === null)) continue;
      const sum = window.reduce((a, b) => a + b, 0);
      results[i] = sum / smoothingLength;
    }
    return results;
  }

  // Alligator Teeth (Red Line): 8-period SMMA, shifted 5 periods forward
  calculateAlligatorTeeth(data) {
    const smma8 = this.calculateSMMA(data, 8);
    let teeth = new Array(data.length).fill(null);
    for (let i = 0; i < data.length; i++) {
      if (i + 5 < data.length) {
        teeth[i + 5] = smma8[i];
      }
    }
    return teeth;
  }

  calculateFisherTransform(data, length = 9) {
    let fishers = new Array(data.length).fill(null);
    let values = new Array(data.length).fill(0);

    for (let i = length; i < data.length; i++) {
      const window = data.slice(i - length + 1, i + 1);
      const high = Math.max(...window.map((d) => d.high));
      const low = Math.min(...window.map((d) => d.low));
      const price = (data[i].high + data[i].low) / 2;

      let val =
        0.33 * 2 * ((price - low) / Math.max(high - low, 0.00001) - 0.5) +
        0.67 * values[i - 1];
      if (val > 0.99) val = 0.999;
      if (val < -0.99) val = -0.999;
      values[i] = val;

      const fish =
        0.5 * Math.log((1 + val) / (1 - val)) + 0.5 * (fishers[i - 1] || 0);
      fishers[i] = fish;
    }
    return fishers;
  }

  async runBacktest({
    symbol,
    strategyName,
    timeframe,
    startDate,
    endDate,
    initialCapital,
    quantity,
  }) {
    try {
      const intervalMap = { "1m": "1m", "5m": "5m", "15m": "15m", "1D": "1d" };
      const interval = intervalMap[timeframe] || "1d";

      // Pad start date by 2 days to "warm up" the ALMA indicator
      const requestedStart = new Date(startDate);
      const p2 = new Date(endDate);
      p2.setHours(23, 59, 59);

      // Yahoo Finance 1m data limitation: max 7 days
      if (interval === "1m") {
        const diffDays = (p2 - requestedStart) / (1000 * 60 * 60 * 24);
        if (diffDays > 7) {
          console.warn(
            "⚠️ Backtest range for 1m exceeded 7 days. Adjusting start date.",
          );
          requestedStart.setTime(p2.getTime() - 7 * 24 * 60 * 60 * 1000);
        }
      }

      const p1 = new Date(requestedStart);
      p1.setDate(p1.getDate() - 2); // Warm-up period

      const queryOptions = {
        period1: p1,
        period2: p2,
        interval: interval,
      };

      const result = await yahooFinance.chart(symbol, queryOptions);
      const allData = result.quotes
        .filter((q) => q.close != null)
        .map((q) => ({
          time: q.date,
          open: q.open,
          high: q.high,
          low: q.low,
          close: q.close,
        }));

      if (allData.length === 0) throw new Error("No historical data found");

      const strategyFn = this.strategies[strategyName];
      if (!strategyFn) throw new Error("Strategy not found");

      const results = strategyFn(
        allData,
        initialCapital,
        quantity,
        requestedStart,
      );
      return results;
    } catch (e) {
      console.error("Backtest Error:", e);
      throw e;
    }
  }

  runALMA(data, initialCapital, quantity, requestedStartDate) {
    if (data.length < 20)
      return {
        stats: {
          initialCapital,
          finalCapital: initialCapital,
          netProfit: 0,
          roi: 0,
          totalTrades: 0,
          winRate: 0,
        },
        trades: [],
        candles: [],
      };
    let capital = parseFloat(initialCapital);
    let trades = [];
    let position = null; // { side, entryPrice, entryTime }

    const almaValues = this.calculateALMA(data);

    for (let i = 10; i < data.length - 1; i++) {
      const closedCandle = data[i];
      const alma = almaValues[i];
      if (alma === null) continue;

      const isRequestedRange =
        new Date(closedCandle.time).getTime() >= requestedStartDate.getTime();

      const isOpenAbove = closedCandle.open > alma;
      const isCloseAbove = closedCandle.close > alma;
      const isOpenBelow = closedCandle.open < alma;
      const isCloseBelow = closedCandle.close < alma;

      if (!position) {
        if (isOpenAbove && isCloseAbove && isRequestedRange) {
          const nextCandle = data[i + 1];
          position = {
            side: "BUY",
            entryPrice: nextCandle.open,
            entryTime: nextCandle.time,
          };
        } else if (isOpenBelow && isCloseBelow && isRequestedRange) {
          const nextCandle = data[i + 1];
          position = {
            side: "SELL",
            entryPrice: nextCandle.open,
            entryTime: nextCandle.time,
          };
        }
      } else {
        if (
          new Date(closedCandle.time).getTime() >
          new Date(position.entryTime).getTime()
        ) {
          if (position.side === "BUY" && isOpenBelow && isCloseBelow) {
            const nextCandle = data[i + 1];
            const exitPrice = nextCandle.open;
            const pnl = (exitPrice - position.entryPrice) * quantity;
            capital += pnl;
            trades.push({
              ...position,
              exitPrice,
              exitTime: nextCandle.time,
              pnl,
              balance: capital,
            });
            position = null;
          } else if (position.side === "SELL" && isOpenAbove && isCloseAbove) {
            const nextCandle = data[i + 1];
            const exitPrice = nextCandle.open;
            const pnl = (position.entryPrice - exitPrice) * quantity;
            capital += pnl;
            trades.push({
              ...position,
              exitPrice,
              exitTime: nextCandle.time,
              pnl,
              balance: capital,
            });
            position = null;
          }
        }
      }
    }

    const visualizedData = data
      .map((d, index) => ({ ...d, alma: almaValues[index] }))
      .filter(
        (d) => new Date(d.time).getTime() >= requestedStartDate.getTime(),
      );

    const netProfit = capital - initialCapital;
    return {
      stats: {
        initialCapital,
        finalCapital: capital,
        netProfit,
        roi: (netProfit / initialCapital) * 100,
        totalTrades: trades.length,
        winRate:
          (trades.filter((t) => t.pnl > 0).length / trades.length) * 100 || 0,
      },
      trades,
      candles: visualizedData,
    };
  }

  runPankajAlma(data, initialCapital, quantity, requestedStartDate) {
    if (data.length < 20)
      return {
        stats: {
          initialCapital,
          finalCapital: initialCapital,
          netProfit: 0,
          roi: 0,
          totalTrades: 0,
          winRate: 0,
        },
        trades: [],
        candles: [],
      };
    let capital = parseFloat(initialCapital);
    let trades = [];
    let position = null; // { side, entryPrice, entryTime }

    const almaValues = this.calculateALMA(data);
    const teethValues = this.calculateAlligatorTeeth(data);

    for (let i = 15; i < data.length; i++) {
      const candle = data[i];
      const alma = almaValues[i];
      const teeth = teethValues[i];
      if (alma === null || teeth === null) continue;

      const isRequestedRange =
        new Date(candle.time).getTime() >= requestedStartDate.getTime();

      const crossedUp = candle.open < alma && candle.close > alma;
      const crossedDown = candle.open > alma && candle.close < alma;

      // Exit logic
      if (position && position.side === "BUY" && crossedDown) {
        const exitPrice = candle.close;
        const pnl = (exitPrice - position.entryPrice) * quantity;
        capital += pnl;
        trades.push({
          ...position,
          exitPrice,
          exitTime: candle.time,
          pnl,
          balance: capital,
        });
        position = null;
      } else if (position && position.side === "SELL" && crossedUp) {
        const exitPrice = candle.close;
        const pnl = (position.entryPrice - exitPrice) * quantity;
        capital += pnl;
        trades.push({
          ...position,
          exitPrice,
          exitTime: candle.time,
          pnl,
          balance: capital,
        });
        position = null;
      }

      // Entry/Reversal logic
      if (!position && isRequestedRange) {
        if (crossedUp && candle.close > teeth) {
          position = {
            side: "BUY",
            entryPrice: candle.close,
            entryTime: candle.time,
          };
        } else if (crossedDown && candle.close < teeth) {
          position = {
            side: "SELL",
            entryPrice: candle.close,
            entryTime: candle.time,
          };
        }
      }
    }

    const visualizedData = data
      .map((d, index) => ({
        ...d,
        alma: almaValues[index],
        teeth: teethValues[index],
      }))
      .filter(
        (d) => new Date(d.time).getTime() >= requestedStartDate.getTime(),
      );

    const netProfit = capital - initialCapital;
    return {
      stats: {
        initialCapital,
        finalCapital: capital,
        netProfit,
        roi: (netProfit / initialCapital) * 100,
        totalTrades: trades.length,
        winRate:
          (trades.filter((t) => t.pnl > 0).length / trades.length) * 100 || 0,
      },
      trades,
      candles: visualizedData,
    };
  }

  runALMANew(data, initialCapital, quantity, requestedStartDate) {
    if (data.length < 20)
      return {
        stats: {
          initialCapital,
          finalCapital: initialCapital,
          netProfit: 0,
          roi: 0,
          totalTrades: 0,
          winRate: 0,
        },
        trades: [],
        candles: [],
      };
    let capital = parseFloat(initialCapital);
    let trades = [];
    let position = null; // { side, entryPrice, entryTime }

    const almaValues = this.calculateALMA(data);

    for (let i = 11; i < data.length; i++) {
      const candle = data[i];
      const alma = almaValues[i];
      const prevAlma = almaValues[i - 1];
      if (alma === null || prevAlma === null) continue;

      const isRequestedRange =
        new Date(candle.time).getTime() >= requestedStartDate.getTime();

      // Improvements:
      // 1. Slope Filter: ALMA must be moving in trade direction
      const slopingUp = alma > prevAlma;
      const slopingDown = alma < prevAlma;

      // 2. Candle Strength: Body must be at least 0.01% of price
      const minBodySize = candle.close * 0.0001;
      const strongBody = Math.abs(candle.close - candle.open) > minBodySize;

      // 3. Breakout Buffer: To avoid fake crosses
      const buyBuffer = alma * 1.0001;
      const sellBuffer = alma * 0.9999;

      const crossedUp =
        candle.open < alma &&
        candle.close > buyBuffer &&
        slopingUp &&
        strongBody;
      const crossedDown =
        candle.open > alma &&
        candle.close < sellBuffer &&
        slopingDown &&
        strongBody;

      if (crossedUp) {
        if (position && position.side === "SELL") {
          const exitPrice = candle.close;
          const pnl = (position.entryPrice - exitPrice) * quantity;
          capital += pnl;
          trades.push({
            ...position,
            exitPrice,
            exitTime: candle.time,
            pnl,
            balance: capital,
          });
          position = null;
        }
        if (!position && isRequestedRange) {
          position = {
            side: "BUY",
            entryPrice: candle.close,
            entryTime: candle.time,
          };
        }
      } else if (crossedDown) {
        if (position && position.side === "BUY") {
          const exitPrice = candle.close;
          const pnl = (exitPrice - position.entryPrice) * quantity;
          capital += pnl;
          trades.push({
            ...position,
            exitPrice,
            exitTime: candle.time,
            pnl,
            balance: capital,
          });
          position = null;
        }
        if (!position && isRequestedRange) {
          position = {
            side: "SELL",
            entryPrice: candle.close,
            entryTime: candle.time,
          };
        }
      }
    }

    const visualizedData = data
      .map((d, index) => ({ ...d, alma: almaValues[index] }))
      .filter(
        (d) => new Date(d.time).getTime() >= requestedStartDate.getTime(),
      );

    const netProfit = capital - initialCapital;
    return {
      stats: {
        initialCapital,
        finalCapital: capital,
        netProfit,
        roi: (netProfit / initialCapital) * 100,
        totalTrades: trades.length,
        winRate:
          (trades.filter((t) => t.pnl > 0).length / trades.length) * 100 || 0,
      },
      trades,
      candles: visualizedData,
    };
  }

  runAlligator(data, initialCapital, quantity, requestedStartDate) {
    if (data.length < 20)
      return {
        stats: {
          initialCapital,
          finalCapital: initialCapital,
          netProfit: 0,
          roi: 0,
          totalTrades: 0,
          winRate: 0,
        },
        trades: [],
        candles: [],
      };
    let capital = parseFloat(initialCapital);
    let trades = [];
    let position = null; // { side, entryPrice, entryTime }

    const teethValues = this.calculateAlligatorTeeth(data);
    const almaValues = this.calculateALMA(data);

    for (let i = 20; i < data.length; i++) {
      const candle = data[i];
      const teeth = teethValues[i];
      if (teeth === null) continue;

      const isRequestedRange =
        new Date(candle.time).getTime() >= requestedStartDate.getTime();

      const crossedUp = candle.open < teeth && candle.close > teeth;
      const crossedDown = candle.open > teeth && candle.close < teeth;

      if (crossedUp) {
        if (position && position.side === "SELL") {
          const exitPrice = candle.close;
          const pnl = (position.entryPrice - exitPrice) * quantity;
          capital += pnl;
          trades.push({
            ...position,
            exitPrice,
            exitTime: candle.time,
            pnl,
            balance: capital,
          });
          position = null;
        }
        if (!position && isRequestedRange) {
          position = {
            side: "BUY",
            entryPrice: candle.close,
            entryTime: candle.time,
          };
        }
      } else if (crossedDown) {
        if (position && position.side === "BUY") {
          const exitPrice = candle.close;
          const pnl = (exitPrice - position.entryPrice) * quantity;
          capital += pnl;
          trades.push({
            ...position,
            exitPrice,
            exitTime: candle.time,
            pnl,
            balance: capital,
          });
          position = null;
        }
        if (!position && isRequestedRange) {
          position = {
            side: "SELL",
            entryPrice: candle.close,
            entryTime: candle.time,
          };
        }
      }
    }

    const visualizedData = data
      .map((d, index) => ({
        ...d,
        teeth: teethValues[index],
        alma: almaValues[index],
      }))
      .filter(
        (d) => new Date(d.time).getTime() >= requestedStartDate.getTime(),
      );

    const netProfit = capital - initialCapital;
    return {
      stats: {
        initialCapital,
        finalCapital: capital,
        netProfit,
        roi: (netProfit / initialCapital) * 100,
        totalTrades: trades.length,
        winRate:
          (trades.filter((t) => t.pnl > 0).length / trades.length) * 100 || 0,
      },
      trades,
      candles: visualizedData,
    };
  }

  runFisher(data, initialCapital, quantity, requestedStartDate) {
    if (data.length < 20)
      return {
        stats: {
          initialCapital,
          finalCapital: initialCapital,
          netProfit: 0,
          roi: 0,
          totalTrades: 0,
          winRate: 0,
        },
        trades: [],
        candles: [],
      };
    let capital = parseFloat(initialCapital);
    let trades = [];
    let position = null;

    const fisherValues = this.calculateFisherTransform(data);

    for (let i = 15; i < data.length; i++) {
      const candle = data[i];
      const fisher = fisherValues[i];
      const trigger = fisherValues[i - 1];
      if (fisher === null || trigger === null) continue;

      const isRequestedRange =
        new Date(candle.time).getTime() >= requestedStartDate.getTime();

      const prevFisher = fisherValues[i - 1];
      const prevTrigger = fisherValues[i - 2];
      if (prevFisher === null || prevTrigger === null) continue;

      const isCrossedUp = fisher > trigger && prevFisher <= prevTrigger;
      const isCrossedDown = fisher < trigger && prevFisher >= prevTrigger;

      if (isCrossedUp) {
        if (position && position.side === "SELL") {
          const exitPrice = candle.close;
          const pnl = (position.entryPrice - exitPrice) * quantity;
          capital += pnl;
          trades.push({
            ...position,
            exitPrice,
            exitTime: candle.time,
            pnl,
            balance: capital,
          });
          position = null;
        }
        if (!position && isRequestedRange) {
          position = {
            side: "BUY",
            entryPrice: candle.close,
            entryTime: candle.time,
          };
        }
      } else if (isCrossedDown) {
        if (position && position.side === "BUY") {
          const exitPrice = candle.close;
          const pnl = (exitPrice - position.entryPrice) * quantity;
          capital += pnl;
          trades.push({
            ...position,
            exitPrice,
            exitTime: candle.time,
            pnl,
            balance: capital,
          });
          position = null;
        }
        if (!position && isRequestedRange) {
          position = {
            side: "SELL",
            entryPrice: candle.close,
            entryTime: candle.time,
          };
        }
      }
    }

    const almaValues = this.calculateALMA(data);
    const teethValues = this.calculateAlligatorTeeth(data);

    const visualizedData = data
      .map((d, index) => ({
        ...d,
        fisher: fisherValues[index],
        trigger: fisherValues[index - 1],
        alma: almaValues[index],
        teeth: teethValues[index],
      }))
      .filter(
        (d) => new Date(d.time).getTime() >= requestedStartDate.getTime(),
      );

    const netProfit = capital - initialCapital;
    return {
      stats: {
        initialCapital,
        finalCapital: capital,
        netProfit,
        roi: (netProfit / initialCapital) * 100,
        totalTrades: trades.length,
        winRate:
          (trades.filter((t) => t.pnl > 0).length / trades.length) * 100 || 0,
      },
      trades,
      candles: visualizedData,
    };
  }

  runSMABandReversal(data, initialCapital, quantity, requestedStartDate) {
    if (data.length < 20)
      return {
        stats: {
          initialCapital,
          finalCapital: initialCapital,
          netProfit: 0,
          roi: 0,
          totalTrades: 0,
          winRate: 0,
        },
        trades: [],
        candles: [],
      };
    let capital = parseFloat(initialCapital);
    let trades = [];
    let position = null; // { side, entryPrice, entryTime }

    const sma1Values = this.calculateDoubleSMA(data, 5, 5, "low");
    const sma2Values = this.calculateDoubleSMA(data, 5, 5, "high");

    for (let i = 15; i < data.length; i++) {
      const candle = data[i];
      const sma1 = sma1Values[i];
      const sma2 = sma2Values[i];
      if (sma1 === null || sma2 === null) continue;

      const isRequestedRange =
        new Date(candle.time).getTime() >= requestedStartDate.getTime();

      const buySignal = candle.open < sma1 && candle.close > sma1;
      const sellSignal = candle.open > sma2 && candle.close < sma2;

      // Reversal Logic
      if (position && position.side === "BUY" && sellSignal) {
        // Exit BUY and Enter SELL
        const exitPrice = candle.close;
        const pnl = (exitPrice - position.entryPrice) * quantity;
        capital += pnl;
        trades.push({
          ...position,
          exitPrice,
          exitTime: candle.time,
          pnl,
          balance: capital,
        });
        position = {
          side: "SELL",
          entryPrice: candle.close,
          entryTime: candle.time,
        };
      } else if (position && position.side === "SELL" && buySignal) {
        // Exit SELL and Enter BUY
        const exitPrice = candle.close;
        const pnl = (position.entryPrice - exitPrice) * quantity;
        capital += pnl;
        trades.push({
          ...position,
          exitPrice,
          exitTime: candle.time,
          pnl,
          balance: capital,
        });
        position = {
          side: "BUY",
          entryPrice: candle.close,
          entryTime: candle.time,
        };
      } else if (!position && isRequestedRange) {
        if (buySignal) {
          position = {
            side: "BUY",
            entryPrice: candle.close,
            entryTime: candle.time,
          };
        } else if (sellSignal) {
          position = {
            side: "SELL",
            entryPrice: candle.close,
            entryTime: candle.time,
          };
        }
      }
    }

    const visualizedData = data
      .map((d, index) => ({
        ...d,
        sma1: sma1Values[index],
        sma2: sma2Values[index],
      }))
      .filter(
        (d) => new Date(d.time).getTime() >= requestedStartDate.getTime(),
      );

    const netProfit = capital - initialCapital;
    return {
      stats: {
        initialCapital,
        finalCapital: capital,
        netProfit,
        roi: (netProfit / initialCapital) * 100,
        totalTrades: trades.length,
        winRate:
          (trades.filter((t) => t.pnl > 0).length / trades.length) * 100 || 0,
      },
      trades,
      candles: visualizedData,
    };
  }

  runTrendFollower(data, initialCapital, quantity, requestedStartDate) {
    let capital = parseFloat(initialCapital);
    let trades = [];
    let position = null;

    const vwapValues = this.calculateVWAP(data);
    const ema9Values = this.calculateEMA(data, 9);
    const ema21Values = this.calculateEMA(data, 21);

    for (let i = 21; i < data.length; i++) {
      const candle = data[i];
      const vwap = vwapValues[i];
      const ema9 = ema9Values[i];
      const ema21 = ema21Values[i];
      if (!vwap || !ema9 || !ema21) continue;

      const isRequestedRange = new Date(candle.time).getTime() >= requestedStartDate.getTime();
      
      if (!position && isRequestedRange) {
        if (candle.close > vwap && ema9 > ema21) {
          position = { side: "BUY", entryPrice: candle.close, entryTime: candle.time, trailingActive: false };
        } else if (candle.close < vwap && ema9 < ema21) {
          position = { side: "SELL", entryPrice: candle.close, entryTime: candle.time, trailingActive: false };
        }
      } else if (position) {
        const pnlPct = position.side === "BUY" 
          ? ((candle.close - position.entryPrice) / position.entryPrice) * 100 
          : ((position.entryPrice - candle.close) / position.entryPrice) * 100;

        let shouldExit = false;
        if (pnlPct >= 20 || pnlPct <= -10) shouldExit = true;
        else if (pnlPct >= 15 && !position.trailingActive) position.trailingActive = true;
        else if (position.trailingActive && pnlPct <= 0) shouldExit = true;

        if (shouldExit) {
          const pnl = (position.side === "BUY" ? (candle.close - position.entryPrice) : (position.entryPrice - candle.close)) * quantity;
          capital += pnl;
          trades.push({ ...position, exitPrice: candle.close, exitTime: candle.time, pnl, balance: capital });
          position = null;
        }
      }
    }

    const visualizedData = data
      .map((d, index) => ({ ...d, vwap: vwapValues[index], ema9: ema9Values[index], ema21: ema21Values[index] }))
      .filter(d => new Date(d.time).getTime() >= requestedStartDate.getTime());

    return {
      stats: { initialCapital, finalCapital: capital, netProfit: capital - initialCapital, roi: ((capital - initialCapital) / initialCapital) * 100, totalTrades: trades.length, winRate: (trades.filter(t => t.pnl > 0).length / trades.length) * 100 || 0 },
      trades,
      candles: visualizedData
    };
  }

  runVolatilityBreakout(data, initialCapital, quantity, requestedStartDate) {
    let capital = parseFloat(initialCapital);
    let trades = [];
    let position = null;
    let rangeHigh = null, rangeLow = null, rangeMid = null;

    for (let i = 5; i < data.length; i++) {
      const candle = data[i];
      const d = new Date(candle.time);
      const timeStr = d.getHours() * 100 + d.getMinutes();

      // Reset range daily (simplified for backtest)
      if (timeStr === 915) { rangeHigh = null; rangeLow = null; }

      if (timeStr >= 915 && timeStr < 930) {
        rangeHigh = rangeHigh === null ? candle.high : Math.max(rangeHigh, candle.high);
        rangeLow = rangeLow === null ? candle.low : Math.min(rangeLow, candle.low);
        rangeMid = (rangeHigh + rangeLow) / 2;
      }

      if (timeStr < 930 || rangeHigh === null) continue;

      if (!position) {
        const prev5 = data.slice(i - 5, i);
        const avgVol = prev5.reduce((a, b) => a + (b.volume || 100), 0) / 5;
        if (candle.close > rangeHigh && (candle.volume || 100) > avgVol) {
          position = { side: "BUY", entryPrice: candle.close, entryTime: candle.time, target: candle.close * 1.015, sl: rangeMid };
        }
      } else {
        if (candle.close >= position.target || candle.close <= position.sl || timeStr >= 1510) {
          const pnl = (candle.close - position.entryPrice) * quantity;
          capital += pnl;
          trades.push({ ...position, exitPrice: candle.close, exitTime: candle.time, pnl, balance: capital });
          position = null;
        }
      }
    }

    const visualizedData = data.filter(d => new Date(d.time).getTime() >= requestedStartDate.getTime());

    return {
      stats: { initialCapital, finalCapital: capital, netProfit: capital - initialCapital, roi: ((capital - initialCapital) / initialCapital) * 100, totalTrades: trades.length, winRate: (trades.filter(t => t.pnl > 0).length / trades.length) * 100 || 0 },
      trades,
      candles: visualizedData
    };
  }
}

module.exports = new BacktestService();
