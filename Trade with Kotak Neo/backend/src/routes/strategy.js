const express = require('express');
const router = express.Router();
const autoTradeService = require('../services/AutoTradeService');
const backtestService = require('../services/BacktestService');

// Get current stats and history
router.get('/status', (req, res) => {
  res.json({
    status: 'success',
    data: {
      stats: autoTradeService.getStats(),
      history: autoTradeService.getHistory(),
      activeStrategies: Array.from(autoTradeService.activeStrategies.keys()),
      activeTimeframes: Object.fromEntries(
        Array.from(autoTradeService.activeStrategies.entries()).map(([sym, config]) => [sym, config.timeframe || '1m'])
      )
    }
  });
});

// Backtest strategy
router.post('/backtest', async (req, res) => {
  try {
    const results = await backtestService.runBacktest(req.body);
    res.json({ status: 'success', data: results });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Toggle strategy for a symbol
router.post('/toggle', (req, res) => {
  const { symbol, enabled, quantity, timeframe, strategyName } = req.body;
  if (!symbol) return res.status(400).json({ error: 'Symbol required' });
  
  autoTradeService.toggleStrategy(symbol, { 
    enabled, 
    quantity, 
    timeframe, 
    strategyName: strategyName || 'ALMA' 
  });
  res.json({ status: 'success', message: `Strategy ${enabled ? 'enabled' : 'disabled'} for ${symbol}` });
});

// Clear history
router.post('/clear-history', (req, res) => {
  autoTradeService.history = [];
  autoTradeService.saveHistory();
  res.json({ status: 'success' });
});

module.exports = router;
