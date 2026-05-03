const express = require("express");
const YahooFinance = require("yahoo-finance2").default;
const axios = require("axios");
const scripMaster = require("../services/ScripMasterService");
const yahooFinance = new YahooFinance();
const router = express.Router();

// Helper to resolve Kotak symbols to Yahoo Finance symbols
const resolveYahooSymbol = async (symbol, exchange, name) => {
  if (!symbol) return null;

  const upperSymbol = symbol.toUpperCase();

  // 1. Direct Index Mappings (Yahoo Format)
  const indexMap = {
    NIFTY: "^NSEI",
    BANKNIFTY: "^NSEBANK",
    FINNIFTY: "NIFTY_FIN_SERVICE.NS",
    MIDCPNIFTY: "^NSEMDCP50",
    SENSEX: "^BSESN",
    BANKEX: "BSE-BANK.BO",
    NIFTY50: "^NSEI",
    NIFTYBANK: "^NSEBANK",
  };

  if (indexMap[upperSymbol]) return indexMap[upperSymbol];

  // 2. Handle already resolved symbols
  if (symbol.startsWith("^") || symbol.includes(".")) return symbol;

  // 3. Option Logic: Try to find specific option, fallback to index
  if (upperSymbol.match(/[CE|PE]$/)) {
    try {
      // Search for the specific option symbol
      const searchRes = await yahooFinance.search(upperSymbol, {
        quotesCount: 3,
      });
      const bestMatch = searchRes.quotes.find(
        (q) => q.symbol.includes(".NS") || q.symbol.includes(".BO"),
      );
      if (bestMatch) return bestMatch.symbol;

      // Fallback: Try to find the underlying index if it's a major index option
      const baseMatch = upperSymbol.match(/^[A-Z]+/);
      if (baseMatch && indexMap[baseMatch[0]]) {
        console.log(
          `📡 Falling back to underlying index for ${upperSymbol}: ${indexMap[baseMatch[0]]}`,
        );
        return indexMap[baseMatch[0]];
      }
    } catch (e) {
      console.warn("Yahoo search/fallback failed for option:", upperSymbol);
    }
  }

  // 4. Default Stock Mapping
  let cleanSymbol = symbol.split("-")[0].split("_")[0];
  const suffix = exchange === "BSE" || exchange === "BSE_FO" ? ".BO" : ".NS";
  return `${cleanSymbol}${suffix}`;
};

// Live Stock Search Proxy using Kotak Scrip Master CSVs
router.get("/search", async (req, res) => {
  const { q: query, baseUrl, token, sid } = req.query;
  if (!query) return res.json({ data: [] });

  try {
    if (baseUrl && token && sid) {
      const cleanBaseUrl = baseUrl.startsWith("http")
        ? baseUrl
        : `https://${baseUrl}`;
      try {
        scripMaster.sync(
          cleanBaseUrl,
          token,
          sid,
          process.env.KOTAK_API_ACCESS_TOKEN,
        );
        const results = await scripMaster.search(query);
        if (results.length > 0) return res.json({ data: results });
      } catch (err) {
        console.warn("Scrip Master Search Failed:", err.message);
      }
    }
    res.json({ data: [] });
  } catch (err) {
    console.error("Search Route Error:", err.message);
    res.status(500).json({ error: "Search failed" });
  }
});

// Live Price Quote for "Moving Candles" (Uses Yahoo)
router.get("/:symbol/quote", async (req, res) => {
  const { symbol } = req.params;
  const { exchange, name } = req.query;
  try {
    const querySymbol = await resolveYahooSymbol(symbol, exchange, name);
    const quote = await yahooFinance.quote(querySymbol);
    res.json({
      price: quote.regularMarketPrice,
      time: Math.floor(Date.now() / 1000),
    });
  } catch (err) {
    res.status(500).json({ error: "Quote failed" });
  }
});

// Live Candlestick History (Uses Yahoo)
router.get("/:symbol/candles", async (req, res) => {
  const { symbol } = req.params;
  const { timeframe = "1D", exchange, name } = req.query;

  try {
    const querySymbol = await resolveYahooSymbol(symbol, exchange, name);
    console.log(
      `📊 Fetching candles for ${symbol} mapped to Yahoo: ${querySymbol}`,
    );

    const intervalMap = {
      "1m": "1m",
      "3m": "2m",
      "5m": "5m",
      "15m": "15m",
      "1D": "1d",
      "1W": "1wk",
    };
    const interval = intervalMap[timeframe] || "1d";

    const p1 = new Date();
    // Yahoo only keeps 1m data for the last 7-30 days
    p1.setDate(p1.getDate() - (interval.endsWith("m") ? 7 : 365));

    const result = await yahooFinance.chart(querySymbol, {
      period1: p1,
      interval: interval,
    });

    if (!result || !result.quotes || result.quotes.length === 0) {
      throw new Error("No data found for this period");
    }

    const formattedData = result.quotes
      .filter((q) => q.date && q.open !== undefined && q.open !== null)
      .map((q) => ({
        time: Math.floor(new Date(q.date).getTime() / 1000),
        open: parseFloat(Number(q.open).toFixed(2)),
        high: parseFloat(Number(q.high).toFixed(2)),
        low: parseFloat(Number(q.low).toFixed(2)),
        close: parseFloat(Number(q.close).toFixed(2)),
      }));

    res.json({ status: "success", data: formattedData });
  } catch (err) {
    console.error(`ERROR fetching ${req.params.symbol}:`, err.message);
    res.status(500).json({ error: "Chart data failed", details: err.message });
  }
});

module.exports = router;
