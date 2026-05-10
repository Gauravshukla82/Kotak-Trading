const yahooFinance = require("yahoo-finance2").default;
const pineInterpreter = require("./PineInterpreter");
const scriptService = require("./ScriptService");

class BacktestService {
  /**
   * Main backtest entry point.
   * Now uses PineInterpreter for all logic.
   */
  async runBacktest({
    symbol,
    strategyName,
    timeframe,
    startDate,
    endDate,
    initialCapital,
    quantity,
    code, // Optional: if provided, use this code directly
  }) {
    try {
      const intervalMap = { "1m": "1m", "5m": "5m", "15m": "15m", "1D": "1d" };
      const interval = intervalMap[timeframe] || "1d";

      const requestedStart = new Date(startDate);
      const p2 = new Date(endDate);
      p2.setHours(23, 59, 59);

      // Yahoo Finance 1m data limitation: max 7 days
      if (interval === "1m") {
        const diffDays = (p2 - requestedStart) / (1000 * 60 * 60 * 24);
        if (diffDays > 7) {
          requestedStart.setTime(p2.getTime() - 7 * 24 * 60 * 60 * 1000);
        }
      }

      const p1 = new Date(requestedStart);
      p1.setDate(p1.getDate() - 30); // 30 day warm-up for indicators

      const result = await yahooFinance.chart(symbol, {
        period1: p1,
        period2: p2,
        interval: interval,
      });

      const allData = result.quotes
        .filter((q) => q.close != null)
        .map((q) => ({
          time: q.date,
          open: q.open,
          high: q.high,
          low: q.low,
          close: q.close,
          volume: q.volume || 0
        }));

      if (allData.length === 0) throw new Error("No historical data found");

      // Determine the Pine Script code to run
      let scriptCode = code;
      if (!scriptCode) {
        const scripts = scriptService.getScripts();
        const script = scripts.find(s => s.name === strategyName || s.id === strategyName);
        if (!script) throw new Error(`Strategy script not found: ${strategyName}`);
        scriptCode = script.code;
      }

      // Execute via Interpreter
      const results = pineInterpreter.run(scriptCode, allData, initialCapital, quantity);

      // Filter candles to requested start date for visualization
      results.candles = results.candles.filter(
        (c) => new Date(c.time).getTime() >= new Date(startDate).getTime()
      );

      return results;
    } catch (e) {
      console.error("Backtest Error:", e);
      throw e;
    }
  }
}

module.exports = new BacktestService();
