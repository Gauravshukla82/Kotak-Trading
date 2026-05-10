import React, { useEffect, useRef, useState } from "react";
import { createChart, CandlestickSeries, LineSeries, createSeriesMarkers } from "lightweight-charts";

const BacktestChart = ({ data, trades, theme = 'dark' }) => {
  const chartContainerRef = useRef();
  const [legendData, setLegendData] = useState(null);

  // Theme configuration
  const themeColors = {
    dark: {
      background: 'transparent',
      text: '#94a3b8',
      grid: '#1e293b',
      border: '#334155',
      alma: '#f472b6',
    },
    light: {
      background: 'transparent',
      text: '#475569',
      grid: '#e2e8f0',
      border: '#cbd5e1',
      alma: '#000000',
    }
  };

  const colors = themeColors[theme] || themeColors.dark;

  useEffect(() => {
    if (!data || data.length === 0) return;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { color: colors.background },
        textColor: colors.text,
        fontSize: 10,
        fontFamily: 'Inter'
      },
      grid: {
        vertLines: { color: colors.grid },
        horzLines: { color: colors.grid },
      },
      crosshair: {
        mode: 0,
        vertLine: { color: colors.text, labelBackgroundColor: '#6366f1' },
        horzLine: { color: colors.text, labelBackgroundColor: '#6366f1' },
      },
      timeScale: {
        borderColor: colors.border,
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (time) => {
          const date = new Date(time * 1000);
          return date.toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
            timeZone: 'Asia/Kolkata'
          });
        }
      },
      localization: {
        timeFormatter: (time) => {
          return new Date(time * 1000).toLocaleString('en-IN', {
            dateStyle: 'short',
            timeStyle: 'short',
            hour12: false,
            timeZone: 'Asia/Kolkata'
          });
        }
      }
    });

    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#22c55e",
      downColor: "#ef4444",
      borderVisible: false,
      wickUpColor: "#22c55e",
      wickDownColor: "#ef4444",
    });

    chart.priceScale('right').applyOptions({
      scaleMargins: { top: 0.05, bottom: 0.2 },
    });

    const almaSeries = chart.addSeries(LineSeries, {
      color: colors.alma,
      lineWidth: 2,
      priceLineVisible: false,
    });

    const teethSeries = chart.addSeries(LineSeries, {
      color: theme === 'light' ? '#ff0000' : '#ef4444',
      lineWidth: 2,
      priceLineVisible: false,
    });

    const fisherSeries = chart.addSeries(LineSeries, {
      color: '#6366f1',
      lineWidth: 2,
      priceLineVisible: false,
      priceScaleId: 'left',
    });

    const triggerSeries = chart.addSeries(LineSeries, {
      color: '#eab308',
      lineWidth: 2,
      priceLineVisible: false,
      priceScaleId: 'left',
    });

    const sma1Series = chart.addSeries(LineSeries, {
      color: '#38bdf8', // Light Blue
      lineWidth: 2,
      priceLineVisible: false,
    });

    const sma2Series = chart.addSeries(LineSeries, {
      color: '#fb923c', // Orange
      lineWidth: 2,
      priceLineVisible: false,
    });

    chart.priceScale('left').applyOptions({
      scaleMargins: { top: 0.85, bottom: 0.05 },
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
      title: 'ZERO',
    });

    const formattedData = data.map(d => ({
      time: Math.floor(new Date(d.time).getTime() / 1000),
      open: d.open,
      high: d.high,
      low: d.low,
      close: d.close,
    }));

    const almaData = data
      .filter(d => d.alma != null)
      .map(d => ({
        time: Math.floor(new Date(d.time).getTime() / 1000),
        value: d.alma,
      }));

    const teethData = data
      .filter(d => d.teeth != null)
      .map(d => ({
        time: Math.floor(new Date(d.time).getTime() / 1000),
        value: d.teeth,
      }));

    const fisherData = data
      .filter(d => d.fisher != null)
      .map(d => ({
        time: Math.floor(new Date(d.time).getTime() / 1000),
        value: d.fisher,
      }));

    const triggerData = data
      .filter(d => d.trigger != null)
      .map(d => ({
        time: Math.floor(new Date(d.time).getTime() / 1000),
        value: d.trigger,
      }));

    const sma1Data = data
      .filter(d => d.sma1 != null)
      .map(d => ({
        time: Math.floor(new Date(d.time).getTime() / 1000),
        value: d.sma1,
      }));

    const sma2Data = data
      .filter(d => d.sma2 != null)
      .map(d => ({
        time: Math.floor(new Date(d.time).getTime() / 1000),
        value: d.sma2,
      }));

    candlestickSeries.setData(formattedData);
    almaSeries.setData(almaData);
    teethSeries.setData(teethData);
    fisherSeries.setData(fisherData);
    triggerSeries.setData(triggerData);
    sma1Series.setData(sma1Data);
    sma2Series.setData(sma2Data);

    // Legend hover logic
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
            s2: param.seriesData.get(sma2Series)?.value
          });
        }
      } else {
        setLegendData(null);
      }
    });

    // Add Markers for Trades
    const markers = [];
    trades.forEach(t => {
      markers.push({
        time: Math.floor(new Date(t.entryTime).getTime() / 1000),
        position: t.side === 'BUY' ? 'belowBar' : 'aboveBar',
        color: t.side === 'BUY' ? '#22c55e' : '#ef4444',
        shape: t.side === 'BUY' ? 'arrowUp' : 'arrowDown',
        text: t.side === 'BUY' ? 'B' : 'S',
      });
      markers.push({
        time: Math.floor(new Date(t.exitTime).getTime() / 1000),
        position: t.side === 'BUY' ? 'aboveBar' : 'belowBar',
        color: '#6366f1',
        shape: 'circle',
        text: t.side === 'BUY' ? 'EB' : 'ES',
      });
    });

    createSeriesMarkers(candlestickSeries, markers.sort((a, b) => a.time - b.time));

    chart.timeScale().fitContent();

    const handleResize = () => {
      if (!chartContainerRef.current) return;
      chart.applyOptions({
        width: chartContainerRef.current.clientWidth,
        height: chartContainerRef.current.clientHeight,
      });
    };

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      chart.remove();
    };
  }, [data, trades, theme]);

  return (
    <div className="relative w-full h-full flex flex-col">
      {/* Legend Overlay - BIG FONT */}
      {legendData && (
        <div className="absolute top-4 right-6 z-20 flex gap-6 text-sm font-black uppercase tracking-widest pointer-events-none bg-[var(--bg-card)]/90 backdrop-blur-md p-3 rounded-xl border border-[var(--border-color)] shadow-2xl">
          <div className="flex flex-col gap-1"><span className="text-[9px] text-gray-500">OPEN</span><span className={legendData.c >= legendData.o ? 'text-green-500' : 'text-red-500'}>{legendData.o.toFixed(2)}</span></div>
          <div className="flex flex-col gap-1"><span className="text-[9px] text-gray-500">HIGH</span><span className={legendData.c >= legendData.o ? 'text-green-500' : 'text-red-500'}>{legendData.h.toFixed(2)}</span></div>
          <div className="flex flex-col gap-1"><span className="text-[9px] text-gray-500">LOW</span><span className={legendData.c >= legendData.o ? 'text-green-500' : 'text-red-500'}>{legendData.l.toFixed(2)}</span></div>
          <div className="flex flex-col gap-1"><span className="text-[9px] text-gray-500">CLOSE</span><span className={legendData.c >= legendData.o ? 'text-green-500' : 'text-red-500'}>{legendData.c.toFixed(2)}</span></div>
          {legendData.a && (
            <div className="flex flex-col gap-1 border-l border-[var(--border-color)] pl-6"><span className="text-[9px] text-gray-500">ALMA</span><span className={theme === 'light' ? 'text-black' : 'text-indigo-500'}>{legendData.a.toFixed(2)}</span></div>
          )}
          {legendData.t && (
            <div className="flex flex-col gap-1 border-l border-[var(--border-color)] pl-6"><span className="text-[9px] text-gray-500">TEETH</span><span className="text-red-500">{legendData.t.toFixed(2)}</span></div>
          )}
          {legendData.f !== undefined && (
            <div className="flex flex-col gap-1 border-l border-[var(--border-color)] pl-6"><span className="text-[9px] text-gray-500">FISH</span><span className="text-indigo-500">{legendData.f.toFixed(2)}</span></div>
          )}
          {legendData.tr !== undefined && (
            <div className="flex flex-col gap-1 border-l border-[var(--border-color)] pl-6"><span className="text-[9px] text-gray-500">TRIG</span><span className="text-yellow-500">{legendData.tr.toFixed(2)}</span></div>
          )}
          {legendData.s1 !== undefined && (
            <div className="flex flex-col gap-1 border-l border-[var(--border-color)] pl-6"><span className="text-[9px] text-gray-500">SMA-L</span><span className="text-sky-400">{legendData.s1.toFixed(2)}</span></div>
          )}
          {legendData.s2 !== undefined && (
            <div className="flex flex-col gap-1 border-l border-[var(--border-color)] pl-6"><span className="text-[9px] text-gray-500">SMA-H</span><span className="text-orange-400">{legendData.s2.toFixed(2)}</span></div>
          )}
        </div>
      )}
      <div ref={chartContainerRef} className="w-full h-full" />
    </div>
  );
};

export default BacktestChart;
