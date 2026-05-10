class PineInterpreter {

  run(rawScript, data, initialCapital, quantity) {
    let capital = parseFloat(initialCapital);
    let trades = [];
    let position = null;

    try {
      // 1. Preprocess: clean comments, resolve input() defaults, strip unsupported syntax
      const { script, scriptVars } = this.preprocessScript(rawScript);

      // Helper: resolve a value that might be a script variable (e.g. alma_length -> 9)
      const resolveNum = (val) => {
        if (val === undefined || val === null) return null;
        const n = parseFloat(val);
        if (!isNaN(n)) return n;
        // Try lookup in scriptVars
        if (scriptVars[val] !== undefined) return parseFloat(scriptVars[val]);
        return null;
      };

      // 2. Calculate Indicators
      const indicators = {};
      const indicatorRegex = /(\w+)\s*=\s*(sma|ema|alma|smma|vwap)\(([^)]+)\)/g;
      let match;
      while ((match = indicatorRegex.exec(script)) !== null) {
        const varName = match[1];
        const type = match[2];
        const rawArgs = match[3].split(',').map(a => a.trim());

        const source = rawArgs[0]; // e.g. 'close'
        const length = resolveNum(rawArgs[1]);
        const p3 = resolveNum(rawArgs[2]);
        const p4 = resolveNum(rawArgs[3]);

        try {
          if (type === 'sma')  indicators[varName] = this.calculateSMA(data, length, source);
          if (type === 'ema')  indicators[varName] = this.calculateEMA(data, length, source);
          if (type === 'smma') indicators[varName] = this.calculateSMMA(data, length, source);
          if (type === 'vwap') indicators[varName] = this.calculateVWAP(data, source);
          if (type === 'alma') {
            const offset = p3 !== null ? p3 : 0.85;
            const sigma  = p4 !== null ? p4 : 6;
            indicators[varName] = this.calculateALMA(data, length || 9, source, offset, sigma);
          }
        } catch (e) {
          throw new Error(`Indicator error [${varName} = ${type}]: ${e.message}`);
        }
      }

      // 3. Crossovers
      const crossRegex = /(\w+)\s*=\s*(crossover|crossunder)\(([^,]+),\s*([^)]+)\)/g;
      while ((match = crossRegex.exec(script)) !== null) {
        const varName = match[1];
        const type = match[2];
        const arg1 = match[3].trim();
        const arg2 = match[4].trim();
        indicators[varName] = this.calculateCross(data, indicators, type, arg1, arg2);
      }

      // 4. Dynamic signal expressions (e.g. buy_signal = open < alma and close > alma)
      const signals = {};
      const signalRegex = /^(\w+)\s*=\s*([^=\n]+)$/gm;
      while ((match = signalRegex.exec(script)) !== null) {
        const name = match[1];
        const expr = match[2].trim();
        // Skip indicator definitions (already handled) and pure numeric assignments
        if (expr.match(/^(sma|ema|alma|smma|vwap|crossover|crossunder)\(/)) continue;
        if (!isNaN(parseFloat(expr))) continue;
        signals[name] = expr;
      }

      // 5. Extract logic blocks
      const logicBlocks = this.extractLogicBlocks(script);

      if (logicBlocks.length === 0) {
        throw new Error("No trade logic found. Use 'if (condition) strategy.entry(...)'");
      }

      // 6. Execution Loop
      for (let i = 2; i < data.length; i++) {
        const candle = data[i];
        const prevCandle = data[i - 1];

        const posSize = position ? (position.side === 'BUY' ? quantity : -quantity) : 0;
        const scope = {
          open: candle.open, high: candle.high, low: candle.low,
          close: candle.close, volume: candle.volume,
          abs: Math.abs, log: Math.log,
          prev_open: prevCandle.open, prev_close: prevCandle.close,
          'strategy.position_size': posSize,
          ...scriptVars
        };

        Object.keys(indicators).forEach(key => {
          scope[key] = indicators[key][i];
          scope[`prev_${key}`] = indicators[key][i - 1];
        });

        // Evaluate dynamic signal expressions in order
        Object.keys(signals).forEach(key => {
          try { scope[key] = this.evaluateCondition(signals[key], scope); }
          catch (e) { console.warn(`Signal [${key}] eval failed:`, e.message); scope[key] = false; }
        });

        for (const block of logicBlocks) {
          if (this.evaluateCondition(block.condition, scope)) {
            this.executeAction(block.action, candle, quantity,
              (side, price, time) => {
                if (position && position.side !== side) {
                  const pnl = position.side === 'BUY'
                    ? (price - position.entryPrice) * quantity
                    : (position.entryPrice - price) * quantity;
                  capital += pnl;
                  trades.push({ ...position, exitPrice: price, exitTime: time, pnl, balance: capital });
                  position = null;
                }
                if (!position) position = { side, entryPrice: price, entryTime: time };
              },
              () => {
                if (position) {
                  const pnl = position.side === 'BUY'
                    ? (candle.close - position.entryPrice) * quantity
                    : (position.entryPrice - candle.close) * quantity;
                  capital += pnl;
                  trades.push({ ...position, exitPrice: candle.close, exitTime: candle.time, pnl, balance: capital });
                  position = null;
                }
              }
            );
          }
        }
      }

      const netProfit = capital - initialCapital;
      const wins = trades.filter(t => t.pnl > 0).length;
      return {
        stats: { initialCapital, finalCapital: capital, netProfit, roi: (netProfit / initialCapital) * 100, totalTrades: trades.length, winRate: trades.length ? (wins / trades.length) * 100 : 0 },
        trades,
        candles: data.map((d, index) => {
          const ci = {};
          Object.keys(indicators).forEach(k => ci[k] = indicators[k][index]);
          return { ...d, ...ci };
        })
      };
    } catch (err) {
      console.error("Interpreter Error:", err);
      throw err;
    }
  }

  preprocessScript(rawScript) {
    // scriptVars stores resolved scalar variables (e.g. alma_length -> 9)
    const scriptVars = {};

    // Step 1: remove line comments
    let script = rawScript.replace(/\/\/.*/g, '');

    // Step 2: resolve input() calls to their default values BEFORE anything else
    // e.g. alma_length = input.int(9, ...) -> alma_length = 9
    script = script.replace(/(\w+)\s*=\s*input\.\w+\s*\(([^,)]+)[^)]*\)/g, (m, varName, defaultVal) => {
      const v = defaultVal.trim();
      scriptVars[varName] = parseFloat(v) || v;
      return `${varName} = ${v}`;
    });
    script = script.replace(/(\w+)\s*=\s*input\s*\(([^,)]+)[^)]*\)/g, (m, varName, defaultVal) => {
      const v = defaultVal.trim();
      scriptVars[varName] = parseFloat(v) || v;
      return `${varName} = ${v}`;
    });

    // Step 3: Also extract plain numeric assignments  e.g.  myLen = 9
    script.split('\n').forEach(line => {
      const m = line.trim().match(/^(\w+)\s*=\s*(\d+\.?\d*)$/);
      if (m) scriptVars[m[1]] = parseFloat(m[2]);
    });

    // Step 4: Strip unsupported Pine v5 decorators
    script = script.replace(/\/\/@version=.*/g, '');
    // Strip strategy(...) call only - single line or multi-line
    script = script.replace(/^strategy\s*\([^)]*\)\s*$/gm, '');
    script = script.replace(/^strategy\s*\([\s\S]*?^\)\s*$/gm, '');
    // Strip plot/display calls
    script = script.replace(/^\s*plot\s*\([^)]*\).*$/gm, '');
    script = script.replace(/^\s*barcolor\s*\([^)]*\).*$/gm, '');
    script = script.replace(/^\s*plotshape\s*\([\s\S]*?^\).*$/gm, '');
    // Strip var table and table.cell lines
    script = script.replace(/^\s*var\s+table.*$/gm, '');
    script = script.replace(/^\s*table\.\w+\s*\(.*$/gm, '');
    // Strip barstate block (the info table at end)
    script = script.replace(/^if\s+barstate\.[\w]+[\s\S]*$/m, '');

    // Step 5: Remove 'ta.' prefix so ta.alma -> alma
    script = script.replace(/ta\./g, '');
    script = script.replace(/math\./g, '');
    script = script.replace(/str\./g, '');
    script = script.replace(/color\./g, '');

    return { script, scriptVars };
  }

  extractLogicBlocks(script) {
    const blocks = [];
    const lines = script.split('\n');
    const ifStack = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const indent = line.length - line.trimStart().length;

      // Pop stack items that are at same or lower indent level
      while (ifStack.length && ifStack[ifStack.length - 1].indent >= indent) ifStack.pop();

      const ifMatch = trimmed.match(/^if\s+(.*)/);
      if (ifMatch) {
        let cond = ifMatch[1].trim().replace(/^\(/, '').replace(/\)$/, '');

        // Inline action? e.g. if (cond) strategy.entry(...)
        const actionMatch = cond.match(/([\s\S]+?)\s+(strategy\.(entry|close)\(.*\))$/);
        if (actionMatch) {
          const fullCond = [...ifStack.map(s => s.cond), actionMatch[1].trim()].join(' and ');
          blocks.push({ condition: fullCond, action: actionMatch[2].trim() });
        } else {
          ifStack.push({ cond, indent });
        }
        continue;
      }

      // Action line inside if block
      if (ifStack.length > 0 && (trimmed.startsWith('strategy.entry') || trimmed.startsWith('strategy.close'))) {
        const fullCond = ifStack.map(s => s.cond).join(' and ');
        blocks.push({ condition: fullCond, action: trimmed });
      }
    }
    return blocks;
  }

  evaluateCondition(condition, scope) {
    let expr = condition
      .replace(/\band\b/g, '&&')
      .replace(/\bor\b/g, '||')
      .replace(/\bnot\b/g, '!');

    // Replace strategy.position_size with safe alias (dot in name = invalid JS identifier)
    expr = expr.replace(/strategy\.position_size/g, '__posSize__');

    // Build a clean scope: only keys that are valid JS identifiers (no dots, no spaces)
    const validIdentifier = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/;
    const cleanScope = { __posSize__: scope['strategy.position_size'] || 0 };
    Object.keys(scope).forEach(k => {
      if (validIdentifier.test(k)) cleanScope[k] = scope[k];
    });

    const keys = Object.keys(cleanScope);
    const values = Object.values(cleanScope);
    try {
      return new Function(...keys, `return (${expr})`).apply(null, values);
    } catch (e) {
      // Don't silently swallow — log the problem so we can debug
      console.warn(`evaluateCondition failed for [${expr}]:`, e.message);
      return false;
    }
  }

  executeAction(actionStr, candle, quantity, onEntry, onExit) {
    if (actionStr.includes('strategy.entry')) {
      const side = actionStr.toLowerCase().includes('strategy.long') ? 'BUY' : 'SELL';
      onEntry(side, candle.close, candle.time);
    } else if (actionStr.includes('strategy.close')) {
      onExit();
    }
  }

  calculateCross(data, indicators, type, arg1, arg2) {
    const results = new Array(data.length).fill(false);
    for (let i = 1; i < data.length; i++) {
      const v1  = indicators[arg1] ? indicators[arg1][i]   : data[i][arg1];
      const v2  = indicators[arg2] ? indicators[arg2][i]   : data[i][arg2];
      const pv1 = indicators[arg1] ? indicators[arg1][i-1] : data[i-1][arg1];
      const pv2 = indicators[arg2] ? indicators[arg2][i-1] : data[i-1][arg2];
      if (v1 == null || v2 == null || pv1 == null || pv2 == null) continue;
      results[i] = type === 'crossover' ? (v1 > v2 && pv1 <= pv2) : (v1 < v2 && pv1 >= pv2);
    }
    return results;
  }

  calculateSMA(data, period, source = 'close') {
    const results = new Array(data.length).fill(null);
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      sum += data[i][source] || 0;
      if (i >= period) { sum -= data[i - period][source] || 0; results[i] = sum / period; }
      else if (i === period - 1) results[i] = sum / period;
    }
    return results;
  }

  calculateEMA(data, period, source = 'close') {
    const k = 2 / (period + 1);
    const results = new Array(data.length).fill(null);
    let ema = data[0][source];
    for (let i = 1; i < data.length; i++) {
      ema = (data[i][source] - ema) * k + ema;
      results[i] = i >= period - 1 ? ema : null;
    }
    return results;
  }

  calculateSMMA(data, period, source = 'close') {
    const results = new Array(data.length).fill(null);
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      if (i < period - 1) { sum += data[i][source] || 0; continue; }
      if (i === period - 1) { sum += data[i][source] || 0; results[i] = sum / period; continue; }
      results[i] = (results[i - 1] * (period - 1) + (data[i][source] || 0)) / period;
    }
    return results;
  }

  calculateALMA(data, window = 9, source = 'close', offset = 0.85, sigma = 6) {
    const m = Math.floor(offset * (window - 1));
    const s = window / sigma;
    const weights = [];
    let wSum = 0;
    for (let j = 0; j < window; j++) {
      const w = Math.exp(-((j - m) ** 2) / (2 * s * s));
      weights.push(w); wSum += w;
    }
    const results = new Array(data.length).fill(null);
    for (let i = window - 1; i < data.length; i++) {
      let sum = 0;
      for (let j = 0; j < window; j++) sum += (data[i - (window - 1 - j)][source] || 0) * weights[j];
      results[i] = sum / wSum;
    }
    return results;
  }

  calculateVWAP(data) {
    const results = new Array(data.length).fill(null);
    let tv = 0, tvol = 0;
    for (let i = 0; i < data.length; i++) {
      const avg = (data[i].high + data[i].low + data[i].close) / 3;
      const vol = data[i].volume || 100;
      tv += avg * vol; tvol += vol;
      results[i] = tv / tvol;
    }
    return results;
  }
}

module.exports = new PineInterpreter();
