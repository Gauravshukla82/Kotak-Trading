import React, { useEffect, useRef, useState } from "react";
import { createChart, CandlestickSeries, LineSeries } from "lightweight-charts";
import axios from "axios";
import { io } from "socket.io-client";

// ALMA Calculation Utility
const calculateALMA = (data, window = 9, offset = 0.85, sigma = 6) => {
  if (data.length < window) return [];
  const m = Math.floor(offset * (window - 1));
  const s = window / sigma;
  const weights = [];
  let weightSum = 0;
  for (let i = 0; i < window; i++) {
    const w = Math.exp(-((i - m) ** 2) / (2 * s * s));
    weights.push(w);
    weightSum += w;
  }
  const results = [];
  for (let i = 0; i < data.length; i++) {
    if (i < window - 1) continue;
    let sum = 0;
    for (let j = 0; j < window; j++) {
      sum += data[i - (window - 1 - j)].close * weights[j];
    }
    results.push({ time: data[i].time, value: sum / weightSum });
  }
  return results;
};

// Alligator Teeth Calculation (SMMA 8 shifted 5)
const calculateTeeth = (data) => {
  const period = 8;
  const shift = 5;
  if (data.length < period) return [];

  let smmas = [];
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      sum += data[i].close;
      smmas.push(null);
    } else if (i === period - 1) {
      sum += data[i].close;
      smmas.push(sum / period);
    } else {
      const prevSMMA = smmas[i - 1];
      smmas.push((prevSMMA * (period - 1) + data[i].close) / period);
    }
  }

  const results = [];
  for (let i = 0; i < data.length; i++) {
    if (i >= shift && smmas[i - shift] !== null) {
      results.push({ time: data[i].time, value: smmas[i - shift] });
    }
  }
  return results;
};

const calculateFisher = (data, length = 9) => {
  if (data.length < length + 1) return { fisher: [], trigger: [] };
  let values = new Array(data.length).fill(0);
  let fishers = [];
  let triggers = [];

  for (let i = 0; i < data.length; i++) {
    if (i < length) {
      fishers.push({ time: data[i].time, value: 0 });
      triggers.push({ time: data[i].time, value: 0 });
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
    values[i] = val;
    const fish =
      0.5 * Math.log((1 + val) / (1 - val)) + 0.5 * fishers[i - 1].value;
    fishers.push({ time: data[i].time, value: fish });
    triggers.push({ time: data[i].time, value: fishers[i - 1].value });
  }
  return { fisher: fishers, trigger: triggers };
};

const calculateDoubleSMA = (data, length = 5, smoothingLength = 5, source = "close") => {
  if (data.length < length + smoothingLength) return [];
  
  let firstSMAs = [];
  for (let i = 0; i < data.length; i++) {
    if (i < length - 1) {
      firstSMAs.push(null);
    } else {
      const window = data.slice(i - length + 1, i + 1);
      const sum = window.reduce((a, b) => a + (b[source] || b.close), 0);
      firstSMAs.push(sum / length);
    }
  }

  let results = [];
  for (let i = 0; i < data.length; i++) {
    if (i < length + smoothingLength - 2) continue;
    const window = firstSMAs.slice(i - smoothingLength + 1, i + 1);
    if (window.some(v => v === null)) continue;
    const sum = window.reduce((a, b) => a + b, 0);
    results.push({ time: data[i].time, value: sum / smoothingLength });
  }
  return results;
};

const TradingChart = ({ stock, socket, theme = "dark" }) => {
  const chartContainerRef = useRef();
  const chartRef = useRef();
  const candlestickSeriesRef = useRef();
  const almaSeriesRef = useRef();
  const teethSeriesRef = useRef();
  const fisherSeriesRef = useRef();
  const triggerSeriesRef = useRef();
  const sma1SeriesRef = useRef();
  const sma2SeriesRef = useRef();
  const [timeframe, setTimeframe] = useState("1m");
  const [loading, setLoading] = useState(false);
  const [legendData, setLegendData] = useState(null);
  const [visibleIndicators, setVisibleIndicators] = useState({
    alma: true,
    teeth: false,
    fisher: true,
    sma: false
  });
  const symbol = stock?.symbol;

  // Theme configuration
  const themeColors = {
    dark: {
      background: "transparent",
      text: "#94a3b8",
      grid: "#1e293b",
      border: "#334155",
      alma: "#f472b6",
      teeth: "#ef4444",
      fisher: "#6366f1",
      trigger: "#eab308",
      sma1: "#38bdf8",
      sma2: "#fb923c",
    },
    light: {
      background: "transparent",
      text: "#475569",
      grid: "#e2e8f0",
      border: "#cbd5e1",
      alma: "#000000",
      teeth: "#ff0000",
    },
  };

  const colors = themeColors[theme] || themeColors.dark;

  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { color: colors.background },
        textColor: colors.text,
        fontSize: 10,
        fontFamily: "Inter",
      },
      grid: {
        vertLines: { color: colors.grid },
        horzLines: { color: colors.grid },
      },
      timeScale: {
        borderColor: colors.border,
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (time) => {
          const date = new Date(time * 1000);
          return date.toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
            timeZone: "Asia/Kolkata",
          });
        },
      },
      localization: {
        timeFormatter: (time) => {
          return new Date(time * 1000).toLocaleString("en-IN", {
            dateStyle: "short",
            timeStyle: "short",
            hour12: false,
            timeZone: "Asia/Kolkata",
          });
        },
      },
      crosshair: {
        mode: 0,
        vertLine: { color: colors.text, labelBackgroundColor: "#6366f1" },
        horzLine: { color: colors.text, labelBackgroundColor: "#6366f1" },
      },
      autoSize: true,
      leftPriceScale: { visible: true, borderColor: colors.border },
    });

    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#22c55e",
      downColor: "#ef4444",
      borderVisible: false,
      wickUpColor: "#22c55e",
      wickDownColor: "#ef4444",
    });

    chart.priceScale("right").applyOptions({
      scaleMargins: { top: 0.05, bottom: 0.2 }, // Main area uses 80% height
    });

    const almaSeries = chart.addSeries(LineSeries, {
      color: colors.alma,
      lineWidth: 2,
      priceLineVisible: false,
    });

    const teethSeries = chart.addSeries(LineSeries, {
      color: colors.teeth,
      lineWidth: 2,
      priceLineVisible: false,
    });

    const fisherSeries = chart.addSeries(LineSeries, {
      color: colors.fisher,
      lineWidth: 2,
      priceLineVisible: false,
      priceScaleId: "left",
    });

    const triggerSeries = chart.addSeries(LineSeries, {
      color: colors.trigger,
      lineWidth: 2,
      priceLineVisible: false,
      priceScaleId: "left",
    });

    const sma1Series = chart.addSeries(LineSeries, {
      color: colors.sma1,
      lineWidth: 2,
      priceLineVisible: false,
    });

    const sma2Series = chart.addSeries(LineSeries, {
      color: colors.sma2,
      lineWidth: 2,
      priceLineVisible: false,
    });

    chart.priceScale("left").applyOptions({
      scaleMargins: { top: 0.85, bottom: 0.05 }, // Fisher area uses bottom 10-15%
      visible: true,
      borderColor: colors.border,
    });

    // Add Zero Line for Fisher
    fisherSeries.createPriceLine({
      price: 0,
      color: colors.grid,
      lineWidth: 1,
      lineStyle: 2, // Dashed
      axisLabelVisible: true,
      title: "ZERO",
    });

    chartRef.current = chart;
    candlestickSeriesRef.current = candlestickSeries;
    almaSeriesRef.current = almaSeries;
    teethSeriesRef.current = teethSeries;
    fisherSeriesRef.current = fisherSeries;
    triggerSeriesRef.current = triggerSeries;
    sma1SeriesRef.current = sma1Series;
    sma2SeriesRef.current = sma2Series;

    // Crosshair move handler for legend
    chart.subscribeCrosshairMove((param) => {
      if (param.time) {
        const candle = param.seriesData.get(candlestickSeries);
        const alma = param.seriesData.get(almaSeries);
        const teeth = param.seriesData.get(teethSeries);
        const fisher = param.seriesData.get(fisherSeries);
        const trigger = param.seriesData.get(triggerSeries);
        if (candle) {
          setLegendData({
            o: candle.open,
            h: candle.high,
            l: candle.low,
            c: candle.close,
            a: alma?.value,
            t: teeth?.value,
            f: fisher?.value,
            tr: trigger?.value,
            s1: param.seriesData.get(sma1Series)?.value,
            s2: param.seriesData.get(sma2Series)?.value,
          });
        }
      } else {
        setLegendData(null);
      }
    });

    const getTimeframeSeconds = (tf) => {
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
    };

    const lastBarRef = { current: null };

    const fetchData = async () => {
      if (!symbol) return;
      setLoading(true);
      try {
        const res = await axios.get(
          `http://localhost:3000/api/stocks/${symbol}/candles?timeframe=${timeframe}`,
        );
        const sorted = res.data.data.sort((a, b) => a.time - b.time);
        candlestickSeries.setData(sorted);
        
        if (visibleIndicators.alma) almaSeries.setData(calculateALMA(sorted));
        else almaSeries.setData([]);

        if (visibleIndicators.teeth) teethSeries.setData(calculateTeeth(sorted));
        else teethSeries.setData([]);

        if (visibleIndicators.fisher) {
          const fisherData = calculateFisher(sorted);
          fisherSeries.setData(fisherData.fisher);
          triggerSeries.setData(fisherData.trigger);
        } else {
          fisherSeries.setData([]);
          triggerSeries.setData([]);
        }

        if (visibleIndicators.sma) {
          sma1Series.setData(calculateDoubleSMA(sorted, 5, 5, "low"));
          sma2Series.setData(calculateDoubleSMA(sorted, 5, 5, "high"));
        } else {
          sma1Series.setData([]);
          sma2Series.setData([]);
        }

        if (sorted.length > 0) {
          lastBarRef.current = { ...sorted[sorted.length - 1] };
        }

        chart.timeScale().fitContent();
      } catch (err) {
        console.error("Fetch error", err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();

    // Socket listener for real-time updates
    if (socket) {
      const handlePriceUpdate = (data) => {
        if (data.symbol !== symbol) return;

        const timeframeSeconds = getTimeframeSeconds(timeframe);
        const roundedTime =
          Math.floor(data.time / timeframeSeconds) * timeframeSeconds;
        const price = parseFloat(data.price);

        if (!lastBarRef.current || roundedTime > lastBarRef.current.time) {
          // Create new bar
          const newBar = {
            time: roundedTime,
            open: price,
            high: price,
            low: price,
            close: price,
          };
          candlestickSeries.update(newBar);
          lastBarRef.current = newBar;
        } else {
          // Update existing bar
          lastBarRef.current.high = Math.max(lastBarRef.current.high, price);
          lastBarRef.current.low = Math.min(lastBarRef.current.low, price);
          lastBarRef.current.close = price;
          candlestickSeries.update(lastBarRef.current);
        }

        // Update legend for current price
        setLegendData((prev) => (prev ? { ...prev, c: price } : null));
      };

      socket.on("price-update", handlePriceUpdate);

      const handleCleanup = () => {
        socket.off("price-update", handlePriceUpdate);
      };

      // We need to return this cleanup from the effect, but we have multiple cleanups.
      // I'll wrap everything.
    }

    const handleResize = () => {
      chart.applyOptions({
        width: chartContainerRef.current.clientWidth,
        height: chartContainerRef.current.clientHeight,
      });
    };

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      if (socket) socket.off("price-update");
      chart.remove();
    };
  }, [symbol, timeframe, theme, socket, visibleIndicators]);

  return (
    <div className="relative w-full h-full flex flex-col bg-transparent">
      {/* Legend Overlay - BIG FONT */}
      {legendData && (
        <div className="absolute top-16 left-6 z-20 flex gap-6 text-sm font-black uppercase tracking-widest pointer-events-none bg-[var(--bg-card)]/90 backdrop-blur-md p-3 rounded-xl border border-[var(--border-color)] shadow-2xl">
          <div className="flex flex-col gap-1">
            <span className="text-[9px] text-gray-500">OPEN</span>
            <span
              className={
                legendData.c >= legendData.o ? "text-green-500" : "text-red-500"
              }
            >
              {legendData.o.toFixed(2)}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[9px] text-gray-500">HIGH</span>
            <span
              className={
                legendData.c >= legendData.o ? "text-green-500" : "text-red-500"
              }
            >
              {legendData.h.toFixed(2)}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[9px] text-gray-500">LOW</span>
            <span
              className={
                legendData.c >= legendData.o ? "text-green-500" : "text-red-500"
              }
            >
              {legendData.l.toFixed(2)}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[9px] text-gray-500">CLOSE</span>
            <span
              className={
                legendData.c >= legendData.o ? "text-green-500" : "text-red-500"
              }
            >
              {legendData.c.toFixed(2)}
            </span>
          </div>
          {legendData.a && (
            <div className="flex flex-col gap-1 border-l border-[var(--border-color)] pl-6">
              <span className="text-[9px] text-gray-500">ALMA</span>
              <span
                className={theme === "light" ? "text-black" : "text-indigo-500"}
              >
                {legendData.a.toFixed(2)}
              </span>
            </div>
          )}
          {legendData.t && (
            <div className="flex flex-col gap-1 border-l border-[var(--border-color)] pl-6">
              <span className="text-[9px] text-gray-500">TEETH</span>
              <span className="text-red-500">{legendData.t.toFixed(2)}</span>
            </div>
          )}
          {legendData.f !== undefined && (
            <div className="flex flex-col gap-1 border-l border-[var(--border-color)] pl-6">
              <span className="text-[9px] text-gray-500">FISHER</span>
              <span className="text-indigo-500">{legendData.f.toFixed(2)}</span>
            </div>
          )}
          {legendData.tr !== undefined && (
            <div className="flex flex-col gap-1 border-l border-[var(--border-color)] pl-6">
              <span className="text-[9px] text-gray-500">TRIG</span>
              <span className="text-yellow-500">{legendData.tr.toFixed(2)}</span>
            </div>
          )}
          {legendData.s1 !== undefined && (
            <div className="flex flex-col gap-1 border-l border-[var(--border-color)] pl-6">
              <span className="text-[9px] text-gray-500">SMA-L</span>
              <span className="text-sky-400">{legendData.s1.toFixed(2)}</span>
            </div>
          )}
          {legendData.s2 !== undefined && (
            <div className="flex flex-col gap-1 border-l border-[var(--border-color)] pl-6">
              <span className="text-[9px] text-gray-500">SMA-H</span>
              <span className="text-orange-400">{legendData.s2.toFixed(2)}</span>
            </div>
          )}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex justify-between items-center px-6 py-3 border-b border-[var(--border-color)] bg-[var(--bg-card)]/30">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
            <span className="text-xs font-black uppercase tracking-widest text-[var(--text-main)]">
              {symbol}
            </span>
          </div>
          <div className="flex bg-[var(--bg-card)] rounded-xl p-1 border border-[var(--border-color)]">
            {["1m", "5m", "15m", "1D"].map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`px-3 py-1 text-[10px] font-black rounded-lg transition-all ${timeframe === tf ? "bg-indigo-500 text-white shadow-lg" : "text-gray-500 hover:text-gray-300"}`}
              >
                {tf}
              </button>
            ))}
          </div>
          <div className="flex bg-[var(--bg-card)] rounded-xl p-1 border border-[var(--border-color)]">
            {[
              { id: "alma", label: "ALMA" },
              { id: "teeth", label: "ALLIGATOR" },
              { id: "fisher", label: "FISHER" },
              { id: "sma", label: "SMA" }
            ].map((ind) => (
              <button
                key={ind.id}
                onClick={() => setVisibleIndicators(prev => ({ ...prev, [ind.id]: !prev[ind.id] }))}
                className={`px-3 py-1 text-[9px] font-black rounded-lg transition-all border border-transparent ${visibleIndicators[ind.id] ? "bg-indigo-500/10 text-indigo-500 border-indigo-500/30" : "text-gray-500 hover:text-gray-400"}`}
              >
                {ind.label}
              </button>
            ))}
          </div>
        </div>
        {loading && (
          <div className="text-[10px] font-black text-indigo-500 animate-pulse uppercase tracking-[0.2em]">
            Syncing...
          </div>
        )}
      </div>

      <div className="flex-1 relative" ref={chartContainerRef} />
    </div>
  );
};

export default TradingChart;
