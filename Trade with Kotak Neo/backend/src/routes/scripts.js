const express = require('express');
const router = express.Router();
const scriptService = require('../services/ScriptService');
const pineInterpreter = require('../services/PineInterpreter');
const YahooFinance = require('yahoo-finance2').default;
const yahooFinance = new YahooFinance();

// List all scripts
router.get('/', (req, res) => {
  res.json({ status: 'success', data: scriptService.getScripts() });
});

// Save/Update script
router.post('/', (req, res) => {
  const { name, code, id } = req.body;
  if (!name || !code) return res.status(400).json({ error: 'Name and Code required' });
  
  const scripts = scriptService.saveScript({ id, name, code });
  res.json({ status: 'success', data: scripts });
});

// Delete script
router.delete('/:id', (req, res) => {
  const scripts = scriptService.deleteScript(req.params.id);
  res.json({ status: 'success', data: scripts });
});

// Run backtest using a Pine Script
router.post('/backtest', async (req, res) => {
  const { symbol, code, timeframe, initialCapital, quantity, startDate, endDate } = req.body;
  
  try {
    const intervalMap = { '1m': '1m', '5m': '5m', '15m': '15m', '1D': '1d' };
    const interval = intervalMap[timeframe] || '1d';
    
    const p1 = new Date(startDate);
    const p2 = new Date(endDate);
    p2.setHours(23, 59, 59);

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

    if (allData.length === 0) throw new Error('No historical data found');

    const results = pineInterpreter.run(code, allData, initialCapital, quantity);
    res.json({ status: 'success', data: results });
  } catch (e) {
    console.error('Pine Backtest Error:', e);
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
