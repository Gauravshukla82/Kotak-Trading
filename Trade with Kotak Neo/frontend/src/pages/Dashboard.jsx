import React, { useState, useEffect, useRef } from "react";
import { useStore } from "../store/useStore";
import {
  LogOut,
  Search,
  TrendingUp,
  TrendingDown,
  Eye,
  BarChart2,
  Trash2,
  X,
  Power,
  Activity,
  History,
  LayoutDashboard,
  FlaskConical,
  Coins,
  Sun,
  Moon,
  FileCode,
} from "lucide-react";
import axios from "axios";
import { io } from "socket.io-client";
import TradingChart from "../components/charts/TradingChart";
import BacktestChart from "../components/charts/BacktestChart";
import StrategyLab from "../components/pine/StrategyLab";

const TradePanel = ({ stock, onClose, tabData, customScripts }) => {
  const { user } = useStore();
  const [side, setSide] = useState("B");
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState(stock.price || 0);
  const [orderType, setOrderType] = useState("MKT");
  const [botTimeframe, setBotTimeframe] = useState("1m");
  const [strategyName, setStrategyName] = useState("ALMA");
  const [product, setProduct] = useState(stock.exchange?.includes("FO") ? "NRML" : "CNC");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const handleTrade = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const orderRes = await axios.post(
        "http://localhost:3000/api/orders/place",
        {
          baseUrl: user.baseUrl,
          token: user.tradingToken,
          sid: user.tradingSid,
          exchange: stock.exchange || "NSE",
          symbol: stock.symbol,
          instrumentToken: stock.instrumentToken,
          quantity: qty,
          price: orderType === "LMT" ? price : 0,
          transactionType: side,
          orderType: orderType,
          product: product,
        },
      );

      if (orderRes.data.status === "success") {
        setMessage({
          type: "success",
          text: `Order Placed! ID: ${orderRes.data.data.nOrdNo || "OK"}`,
        });
        setTimeout(onClose, 2000);
      } else {
        setMessage({
          type: "error",
          text: orderRes.data.message || "Rejected",
        });
      }
    } catch (err) {
      setMessage({
        type: "error",
        text: err.response?.data?.message || "Trade Failed",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#1e293b] border border-gray-700 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200">
        <div
          className={`p-1 flex ${side === "B" ? "bg-green-500/10" : "bg-red-500/10"}`}
        >
          <button
            onClick={() => setSide("B")}
            className={`flex-1 py-3 text-sm font-bold rounded-xl transition-all ${side === "B" ? "bg-green-600 text-white shadow-lg" : "text-green-500 hover:bg-green-500/5"}`}
          >
            BUY
          </button>
          <button
            onClick={() => setSide("S")}
            className={`flex-1 py-3 text-sm font-bold rounded-xl transition-all ${side === "S" ? "bg-red-600 text-white shadow-lg" : "text-red-500 hover:bg-red-500/5"}`}
          >
            SELL
          </button>
        </div>
        <div className="p-6 space-y-6 text-left">
          <div className="flex justify-between items-start">
            <div>
              <h2 className="text-xl font-black text-white uppercase tracking-tighter">
                {stock.symbol}
              </h2>
              <p className="text-[10px] text-gray-500 uppercase tracking-widest">
                {stock.name}
              </p>
            </div>
            <button
              onClick={onClose}
              className="text-gray-500 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">
                Quantity
              </label>
              <input
                type="number"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full bg-gray-900 border border-gray-700 rounded-xl p-3 text-white focus:outline-none"
              />
            </div>
            <div className="space-y-2">
              <label className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">
                Product
              </label>
              <select
                value={product}
                onChange={(e) => setProduct(e.target.value)}
                className="w-full bg-gray-900 border border-gray-700 rounded-xl p-3 text-white focus:outline-none"
              >
                {stock.exchange?.includes("FO") ? (
                  <>
                    <option value="NRML">Normal</option>
                    <option value="MIS">Intraday</option>
                  </>
                ) : (
                  <>
                    <option value="CNC">Delivery</option>
                    <option value="MIS">Intraday</option>
                  </>
                )}
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">
                Order Type
              </label>
              <select
                value={orderType}
                onChange={(e) => setOrderType(e.target.value)}
                className="w-full bg-gray-900 border border-gray-700 rounded-xl p-3 text-white focus:outline-none"
              >
                <option value="MKT">Market</option>
                <option value="LMT">Limit</option>
              </select>
            </div>
          </div>
          {orderType === "LMT" && (
            <div className="space-y-2 animate-in slide-in-from-top-2 duration-200">
              <label className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">
                Limit Price
              </label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 font-bold">₹</span>
                <input
                  type="number"
                  step="0.05"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-gray-900 border border-gray-700 rounded-xl p-3 pl-8 text-white focus:border-green-500 outline-none"
                />
              </div>
            </div>
          )}
          {message && (
            <div
              className={`p-3 rounded-xl text-xs text-center border ${message.type === "success" ? "bg-green-500/10 text-green-400 border-green-500/20" : "bg-red-500/10 text-red-400 border-red-500/20"}`}
            >
              {message.text}
            </div>
          )}
          <button
            disabled={busy}
            onClick={handleTrade}
            className={`w-full py-4 rounded-xl font-black text-white tracking-widest transform active:scale-95 ${busy ? "bg-gray-700" : side === "B" ? "bg-green-600" : "bg-red-600"}`}
          >
            {busy
              ? "PROCESSING..."
              : side === "B"
                ? "CONFIRM BUY"
                : "CONFIRM SELL"}
          </button>
          <div className="pt-4 border-t border-gray-800 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">
                Bot Interval
              </label>
              <select
                value={botTimeframe}
                onChange={(e) => setBotTimeframe(e.target.value)}
                className="bg-gray-900 border border-gray-700 rounded-lg text-[10px] px-2 py-1 text-white focus:outline-none"
              >
                {["1m", "3m", "5m", "15m", "1h", "1D"].map((tf) => (
                  <option key={tf} value={tf}>
                    {tf}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between">
              <label className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">
                Strategy
              </label>
              <select
                value={strategyName}
                onChange={(e) => setStrategyName(e.target.value)}
                className="bg-gray-900 border border-gray-700 rounded-lg text-[10px] px-2 py-1 text-white focus:outline-none"
              >
                {customScripts.map((script) => (
                  <option key={script.id} value={script.name}>
                    {script.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              onClick={async () => {
                const isCurrentlyEnabled = tabData?.activeStrategies?.includes(
                  stock.symbol,
                );
                const isEnabled = !isCurrentlyEnabled;
                try {
                  await axios.post(
                    "http://localhost:3000/api/strategy/toggle",
                    {
                      symbol: stock.symbol,
                      enabled: isEnabled,
                      quantity: qty,
                      timeframe: botTimeframe,
                      strategyName: strategyName,
                    },
                  );
                  alert(
                    `Auto-Trade ${isEnabled ? "Enabled" : "Disabled"} for ${stock.symbol} on ${botTimeframe}`,
                  );
                  onClose();
                } catch (e) {
                  alert("Toggle failed");
                }
              }}
              className={`w-full py-3 rounded-xl font-bold text-xs border ${tabData?.activeStrategies?.includes(stock.symbol) ? "bg-red-600/10 border-red-500 text-red-500" : "bg-gray-800 border-gray-700 text-gray-400"}`}
            >
              {tabData?.activeStrategies?.includes(stock.symbol)
                ? "🛑 STOP ACTIVE BOT"
                : `🤖 ENABLE ${strategyName} BOT`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const Dashboard = () => {
  const {
    user,
    logoutUser,
    watchlist,
    selectedStock,
    setSelectedStock,
    addToWatchlist,
    removeFromWatchlist,
    clearWatchlist,
    updateWatchlistPrice,
    isLive,
    setLive,
    theme,
    toggleTheme,
  } = useStore();
  const [activeTab, setActiveTab] = useState("chart");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showTrade, setShowTrade] = useState(false);
  const [tabData, setTabData] = useState([]);
  const [backtestData, setBacktestData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [customScripts, setCustomScripts] = useState([]);
  const socketRef = useRef(null);

  const fetchCustomScripts = async () => {
    try {
      const res = await axios.get("http://localhost:3000/api/scripts");
      setCustomScripts(res.data.data);
    } catch (e) {
      console.error("Fetch custom scripts failed", e);
    }
  };

  useEffect(() => {
    fetchCustomScripts();
  }, []);

  useEffect(() => {
    if (!isLive) {
      if (socketRef.current) socketRef.current.disconnect();
      return;
    }
    socketRef.current = io("http://localhost:3000");
    socketRef.current.on("price-update", (data) =>
      updateWatchlistPrice(data.symbol, data.price),
    );
    return () => {
      if (socketRef.current) socketRef.current.disconnect();
    };
  }, [isLive]);

  useEffect(() => {
    if (socketRef.current && isLive) {
      watchlist.forEach((stock) =>
        socketRef.current.emit("subscribe", {
          symbol: stock.symbol,
          token: user.tradingToken,
          instrumentToken: stock.instrumentToken,
          exchange: stock.exchange,
        }),
      );
      if (selectedStock)
        socketRef.current.emit("subscribe", {
          symbol: selectedStock.symbol,
          token: user.tradingToken,
          instrumentToken: selectedStock.instrumentToken,
          exchange: selectedStock.exchange,
        });
    }
  }, [watchlist.length, isLive, selectedStock?.symbol]);

  const fetchData = async () => {
    if (activeTab === "chart") return;
    
    try {
      if (activeTab === "bot") {
        const res = await axios.get("http://localhost:3000/api/strategy/status");
        if (res.data.status === "success") setTabData(res.data.data);
      } else if (activeTab === "orders" || activeTab === "trades" || activeTab === "positions") {
        const endpoint = activeTab === "orders" ? "book" : (activeTab === "trades" ? "trades" : "positions");
        const res = await axios.get(`http://localhost:3000/api/orders/${endpoint}`, {
          params: {
            baseUrl: user.baseUrl,
            token: user.tradingToken,
            sid: user.tradingSid
          }
        });
        if (res.data.status === "success") setTabData(res.data.data);
      }
    } catch (e) {
      console.error("Fetch failed", e);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, activeTab === "bot" ? 2000 : 15000);
    return () => clearInterval(interval);
  }, [activeTab, isLive]);

  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      if (searchQuery.trim().length > 1) handleSearch(searchQuery);
      else setSearchResults([]);
    }, 500);
    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery]);

  const handleSearch = async (query) => {
    setIsSearching(true);
    try {
      const res = await axios.get(`http://localhost:3000/api/stocks/search`, {
        params: {
          q: query,
          baseUrl: user.baseUrl,
          token: user.tradingToken,
          sid: user.tradingSid,
        },
      });
      if (res.data?.data) setSearchResults(res.data.data);
    } catch (err) {
      console.error(err);
    } finally {
      setIsSearching(false);
    }
  };

  const tabs = [
    {
      id: "chart",
      label: "Live Chart",
      icon: <Activity className="w-4 h-4" />,
    },
    { id: "orders", label: "Orders", icon: <Eye className="w-4 h-4" /> },
    { id: "trades", label: "Trades", icon: <History className="w-4 h-4" /> },
    {
      id: "positions",
      label: "Positions",
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    { id: "bot", label: "Auto Bot", icon: <Power className="w-4 h-4" /> },
    {
      id: "backtest",
      label: "Backtest",
      icon: <FlaskConical className="w-4 h-4" />,
    },
    {
      id: "pine",
      label: "Strategy Lab",
      icon: <FileCode className="w-4 h-4" />,
    },
  ];

  return (
    <div
      className="flex h-screen w-full bg-[var(--bg-main)] text-[var(--text-main)] overflow-hidden transition-colors duration-300"
      data-theme={theme}
    >
      {/* Sidebar */}
      <aside className="w-80 flex flex-col border-r border-[var(--border-color)] bg-[var(--bg-sidebar)] relative z-20 transition-colors duration-300">
        <div className="p-6 border-b border-[var(--border-color)]">
          <div className="flex justify-between items-center">
            <div className="flex gap-3 items-center">
              <div className="w-10 h-10 rounded-full bg-indigo-500 flex items-center justify-center font-bold text-white shadow-lg shadow-indigo-500/20">
                {user?.name?.charAt(0) || "U"}
              </div>
              <div className="text-left">
                <h3 className="font-semibold">{user?.name || "Trader"}</h3>
                <p className="text-[10px] text-indigo-400 uppercase">
                  UCC: {user?.ucc || "N/A"}
                </p>
              </div>
            </div>
            <button
              onClick={logoutUser}
              className="text-gray-500 hover:text-red-400 p-2"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 border-b border-[var(--border-color)]">
          <button
            onClick={() => setLive(!isLive)}
            className={`w-full py-3 rounded-xl flex items-center justify-center gap-3 transition-all ${isLive ? "bg-green-600 shadow-lg shadow-green-600/30" : "bg-transparent border border-[var(--border-color)]"}`}
          >
            <Power
              className={`w-4 h-4 ${isLive ? "animate-pulse" : "text-gray-500"}`}
            />
            <span className="text-xs font-black uppercase tracking-widest">
              {isLive ? "LIVE STREAMING" : "START STREAM"}
            </span>
          </button>
        </div>

        <div className="p-4">
          <div className="relative flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
              <input
                type="text"
                placeholder="Search stocks..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-transparent border border-[var(--border-color)] rounded-xl pl-10 pr-4 py-2.5 focus:border-indigo-500 outline-none"
              />
            </div>
            <button
              onClick={async () => {
                try {
                  const res = await axios.get(
                    `http://localhost:3000/api/stocks/search`,
                    {
                      params: {
                        q: "SYNC_TRIGGER",
                        baseUrl: user.baseUrl,
                        token: user.tradingToken,
                        sid: user.tradingSid,
                      },
                    },
                  );
                  alert("Scrip Master Sync Started!");
                } catch (e) {
                  alert("Sync failed");
                }
              }}
              title="Sync Scrip Master"
              className="px-3 bg-transparent border border-[var(--border-color)] rounded-xl text-gray-500 hover:text-indigo-500 transition-all"
            >
              <History className="w-4 h-4" />
            </button>
          </div>
          {searchQuery.length > 1 && (
            <div className="absolute top-16 left-4 right-4 z-50 bg-transparent border border-[var(--border-color)] rounded-xl shadow-2xl max-h-64 overflow-y-auto">
              {isSearching ? (
                <div className="p-4 text-center text-xs text-gray-500">
                  Searching...
                </div>
              ) : (
                searchResults.map((s) => (
                  <button
                    key={s.symbol}
                    onClick={() => {
                      setSelectedStock(s);
                      addToWatchlist(s);
                      setSearchQuery("");
                    }}
                    className="w-full text-left px-4 py-3 border-b border-[var(--border-color)] hover:bg-[var(--bg-main)] flex justify-between items-center group"
                  >
                    <div>
                      <div className="font-bold uppercase group-hover:text-indigo-400">
                        {s.symbol}
                      </div>
                      <div className="text-[10px] text-gray-500 uppercase">
                        {s.name}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3 text-[10px] font-black text-gray-500 tracking-[0.2em] flex items-center justify-between uppercase border-t border-[var(--border-color)]">
          <div className="flex items-center gap-2">
            WATCHLIST{" "}
            {isLive && (
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse"></span>
            )}
          </div>
          {watchlist.length > 0 && (
            <button
              onClick={clearWatchlist}
              className="text-red-500 hover:underline"
            >
              CLEAN
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {watchlist.map((stock) => (
            <div key={stock.symbol} className="group relative">
              <button
                onClick={() => setSelectedStock(stock)}
                className={`w-full px-5 py-4 border-l-4 transition-all flex justify-between items-center ${selectedStock?.symbol === stock.symbol ? "border-indigo-500 bg-[var(--bg-main)]" : "border-transparent hover:bg-[var(--bg-main)]"}`}
              >
                <div className="text-left">
                  <h4 className="font-black uppercase">{stock.symbol}</h4>
                  <p className="text-[9px] text-gray-600 uppercase truncate max-w-[140px]">
                    {stock.name}
                  </p>
                </div>
                <div className="text-right">
                  <div className="font-mono text-sm font-black">
                    {isLive && stock.price > 0
                      ? `₹${Number(stock.price).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`
                      : "Paused"}
                  </div>
                </div>
              </button>
              <button
                onClick={() => removeFromWatchlist(stock.symbol)}
                className="absolute right-0 top-0 h-full px-2 opacity-0 group-hover:opacity-100 text-red-500 hover:bg-red-500/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {selectedStock ? (
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            {/* Main Tabs Header */}
            <div className="flex justify-between items-center bg-transparent border-b border-[var(--border-color)] px-6">
              <div className="flex">
                {tabs.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 px-8 py-5 text-[10px] font-black uppercase tracking-[0.2em] transition-all border-b-2 ${activeTab === tab.id ? "border-indigo-500 text-indigo-500 bg-[var(--bg-main)]" : "border-transparent text-gray-500 hover:text-gray-400"}`}
                  >
                    {tab.icon} {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex gap-3 items-center">
                <button
                  onClick={toggleTheme}
                  className="w-10 h-10 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex items-center justify-center text-gray-400 hover:text-indigo-500 transition-all"
                >
                  {theme === "dark" ? (
                    <Sun className="w-4 h-4" />
                  ) : (
                    <Moon className="w-4 h-4" />
                  )}
                </button>
                <button
                  onClick={() => setShowTrade(true)}
                  className="bg-green-600 hover:bg-green-500 text-white text-[10px] font-black px-6 py-2 rounded-xl shadow-lg transition-all active:scale-95"
                >
                  BUY
                </button>
                <button
                  onClick={() => setShowTrade(true)}
                  className="bg-red-600 hover:bg-red-500 text-white text-[10px] font-black px-6 py-2 rounded-xl shadow-lg transition-all active:scale-95"
                >
                  SELL
                </button>
              </div>
            </div>

            {/* Tab Content Area */}
            <div className="flex-1 overflow-hidden p-4 bg-[var(--bg-main)] transition-colors duration-300">
              {activeTab === "chart" ? (
                <div className="h-full rounded-2xl overflow-hidden border border-[var(--border-color)] bg-transparent relative">
                  <TradingChart
                    stock={selectedStock}
                    socket={socketRef.current}
                    theme={theme}
                  />
                  {!isLive && (
                    <div className="absolute inset-0 bg-black/40 backdrop-blur-[1px] flex items-center justify-center z-10">
                      <p className="text-[10px] font-black tracking-[0.8em] text-white/20 uppercase">
                        Stream Inactive
                      </p>
                    </div>
                  )}
                </div>
              ) : activeTab === "bot" ? (
                <div className="h-full flex flex-col bg-transparent rounded-2xl border border-[var(--border-color)] overflow-hidden">
                  <div className="grid grid-cols-3 gap-6 p-6 border-b border-[var(--border-color)] bg-[var(--bg-main)]">
                    <div className="bg-transparent p-5 rounded-2xl border border-[var(--border-color)]">
                      <div className="text-[9px] text-gray-500 font-black uppercase tracking-widest mb-2">
                        Active Bots
                      </div>
                      <div className="text-3xl font-black text-indigo-500">
                        {tabData?.activeStrategies?.length || 0}
                      </div>
                    </div>
                    <div className="bg-transparent p-5 rounded-2xl border border-[var(--border-color)]">
                      <div className="text-[9px] text-gray-500 font-black uppercase tracking-widest mb-2">
                        Total Executions
                      </div>
                      <div className="text-3xl font-black text-blue-500">
                        {tabData?.stats?.totalTrades || 0}
                      </div>
                    </div>
                    <div className="bg-transparent p-5 rounded-2xl border border-[var(--border-color)]">
                      <div className="text-[9px] text-gray-500 font-black uppercase tracking-widest mb-2">
                        Accuracy
                      </div>
                      <div className="text-3xl font-black text-green-500">
                        {tabData?.stats?.totalTrades
                          ? (
                              (tabData.stats.successCount /
                                tabData.stats.totalTrades) *
                              100
                            ).toFixed(0)
                          : 0}
                        %
                      </div>
                    </div>
                  </div>

                  {tabData?.activeStrategies?.length > 0 && (
                    <div className="px-8 py-2 bg-indigo-500/5 flex items-center gap-3 border-b border-indigo-500/10">
                      <span className="text-[9px] font-black text-indigo-400 uppercase tracking-widest">
                        Active Bots:
                      </span>
                      <div className="flex gap-2">
                        {tabData.activeStrategies.map((sym) => (
                          <div
                            key={sym}
                            className="flex items-center bg-indigo-500/20 text-indigo-500 text-[10px] font-black rounded border border-indigo-500/30 uppercase overflow-hidden"
                          >
                            <span className="px-2 py-0.5">
                              {sym}{" "}
                              <span className="ml-1 opacity-50">
                                [{tabData.activeTimeframes?.[sym] || "1m"}]
                              </span>
                            </span>
                            <button
                              onClick={async () => {
                                try {
                                  await axios.post(
                                    "http://localhost:3000/api/strategy/toggle",
                                    { symbol: sym, enabled: false },
                                  );
                                  fetchData();
                                } catch (e) {
                                  alert("Stop failed");
                                }
                              }}
                              className="bg-indigo-500/20 px-1.5 py-0.5 hover:bg-indigo-500 hover:text-white transition-all border-l border-indigo-500/30"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex-1 overflow-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="sticky top-0 bg-transparent text-gray-500 font-black uppercase tracking-widest py-4 border-b border-[var(--border-color)]">
                        <tr>
                          <th className="px-8 py-4">Execution Time</th>
                          <th className="px-8 py-4">Symbol</th>
                          <th className="px-8 py-4 text-center">Type</th>
                          <th className="px-8 py-4">Status</th>
                          <th className="px-8 py-4 text-right">
                            Server Response
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-color)]">
                        {tabData?.history?.map((h) => (
                          <tr
                            key={h.id}
                            className="hover:bg-[var(--bg-main)] transition-all"
                          >
                            <td className="px-8 py-4 text-gray-500 font-mono italic">
                              {h.time.split("T")[1].split(".")[0]}
                            </td>
                            <td className="px-8 py-4 font-black">{h.symbol}</td>
                            <td className="px-8 py-4 text-center">
                              <span
                                className={`px-3 py-1 rounded-lg text-[9px] font-black ${h.side === "BUY" ? "bg-green-500/10 text-green-500" : "bg-red-500/10 text-red-500"}`}
                              >
                                {h.side}
                              </span>
                            </td>
                            <td className="px-8 py-4">
                              <span
                                className={`px-3 py-1 rounded-full text-[9px] font-black ${h.status === "SUCCESS" ? "bg-green-600 text-white" : "bg-red-600 text-white"}`}
                              >
                                {h.status}
                              </span>
                            </td>
                            <td className="px-8 py-4 text-right text-gray-500 italic">
                              {h.message}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (activeTab === "orders" || activeTab === "trades" || activeTab === "positions") ? (
                <div className="h-full flex flex-col bg-transparent rounded-2xl border border-[var(--border-color)] overflow-hidden">
                  <div className="flex-1 overflow-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="sticky top-0 bg-transparent text-gray-500 font-black uppercase tracking-widest py-4 border-b border-[var(--border-color)]">
                        {activeTab === "positions" ? (
                          <tr>
                            <th className="px-8 py-4">Symbol</th>
                            <th className="px-8 py-4">Product</th>
                            <th className="px-8 py-4 text-right">Net Qty</th>
                            <th className="px-8 py-4 text-right">Avg Price</th>
                            <th className="px-8 py-4 text-right">LTP</th>
                            <th className="px-8 py-4 text-right">P&L</th>
                          </tr>
                        ) : (
                          <tr>
                            <th className="px-8 py-4">{activeTab === "orders" ? "Order Time" : "Trade Time"}</th>
                            <th className="px-8 py-4">Symbol</th>
                            <th className="px-8 py-4">Type</th>
                            <th className="px-8 py-4 text-right">Qty</th>
                            <th className="px-8 py-4 text-right">Price</th>
                            <th className="px-8 py-4 text-center">Status</th>
                            <th className="px-8 py-4 text-right">Product</th>
                          </tr>
                        )}
                      </thead>
                      <tbody className="divide-y divide-[var(--border-color)]">
                        {Array.isArray(tabData) && tabData.length > 0 ? tabData.map((item, idx) => (
                          <tr key={idx} className="hover:bg-[var(--bg-main)] transition-all">
                            {activeTab === "positions" ? (
                              <>
                                <td className="px-8 py-4 font-black">{item.sym || item.trdSym || item.tsym || "-"}</td>
                                <td className="px-8 py-4 text-gray-500 font-bold">{item.prod || item.prd || "-"}</td>
                                <td className="px-8 py-4 text-right font-mono">{item.nqty || item.qty || "0"}</td>
                                <td className="px-8 py-4 text-right font-mono">₹{item.avgPrc || item.avgprc || "0"}</td>
                                <td className="px-8 py-4 text-right font-mono text-indigo-400">₹{item.lp || item.ltp || "0"}</td>
                                <td className={`px-8 py-4 text-right font-black ${Number(item.urpl || 0) >= 0 ? "text-green-500" : "text-red-500"}`}>
                                  ₹{Number(item.urpl || 0).toFixed(2)}
                                </td>
                              </>
                            ) : (
                              <>
                                <td className="px-8 py-4 text-gray-500 font-mono">
                                  {item.ordDtTm || item.ordEntTm || item.ordTime || "-"}
                                </td>
                                <td className="px-8 py-4 font-black">{item.trdSym || item.sym || "-"}</td>
                                <td className="px-8 py-4">
                                  <span className={`px-2 py-0.5 rounded text-[9px] font-black ${(item.trnsTp === "B" || item.trantp === "B") ? "bg-green-500/10 text-green-500" : "bg-red-500/10 text-red-500"}`}>
                                    {(item.trnsTp === "B" || item.trantp === "B") ? "BUY" : "SELL"}
                                  </span>
                                </td>
                                <td className="px-8 py-4 text-right font-mono">{item.qty || "0"}</td>
                                <td className="px-8 py-4 text-right font-mono">₹{item.prc || item.price || "0"}</td>
                                <td className="px-8 py-4 text-center">
                                  <span className={`px-2 py-1 rounded-full text-[9px] font-black ${(item.stat?.toLowerCase().includes("complete") || item.stat === "Ok") ? "bg-green-600 text-white" : "bg-red-600 text-white"}`}>
                                    {item.stat || item.status || "REJECTED"}
                                  </span>
                                </td>
                                <td className="px-8 py-4 text-right text-gray-500 font-bold">{item.prod || item.prd || "-"}</td>
                              </>
                            )}
                          </tr>
                        )) : (
                          <tr>
                            <td colSpan="7" className="px-8 py-10 text-center text-gray-500 uppercase tracking-widest text-[10px]">
                              No {activeTab} found
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : activeTab === "backtest" ? (
                <div className="h-full flex flex-col bg-transparent rounded-2xl border border-[var(--border-color)] overflow-hidden">
                  <div className="p-6 border-b border-[var(--border-color)] bg-transparent flex flex-wrap gap-4 items-end">
                    <div className="space-y-1">
                      <label className="text-[9px] text-gray-500 font-black uppercase">
                        Symbol
                      </label>
                      <input
                        disabled
                        value={selectedStock.symbol}
                        className="w-24 bg-transparent border border-[var(--border-color)] rounded px-3 py-2 text-[10px] font-black"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] text-gray-500 font-black uppercase">
                        Initial Capital (₹)
                      </label>
                      <input
                        id="bt-capital"
                        type="number"
                        defaultValue="100000"
                        className="w-32 bg-transparent border border-[var(--border-color)] rounded px-3 py-2 text-[10px] font-black outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] text-gray-500 font-black uppercase">
                        Quantity
                      </label>
                      <input
                        id="bt-qty"
                        type="number"
                        defaultValue="10"
                        className="w-20 bg-transparent border border-[var(--border-color)] rounded px-3 py-2 text-[10px] font-black outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] text-gray-500 font-black uppercase">
                        Timeframe
                      </label>
                      <select
                        id="bt-tf"
                        className="w-20 bg-transparent border border-[var(--border-color)] rounded px-3 py-2 text-[10px] font-black outline-none"
                      >
                        <option value="1m">1m</option>
                        <option value="5m">5m</option>
                        <option value="15m">15m</option>
                        <option value="1D">1D</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] text-gray-500 font-black uppercase">
                        Strategy
                      </label>
                      <select
                        id="bt-strategy"
                        className="w-48 bg-transparent border border-[var(--border-color)] rounded px-3 py-2 text-[10px] font-black outline-none"
                      >
                        {customScripts.map(s => (
                          <option key={s.id} value={`custom:${s.id}`} className="bg-[var(--bg-card)] text-[var(--text-main)]">
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] text-gray-500 font-black uppercase">
                        Start Date
                      </label>
                      <input
                        id="bt-start"
                        type="date"
                        defaultValue={
                          new Date(Date.now() - 7 * 24 * 3600 * 1000)
                            .toISOString()
                            .split("T")[0]
                        }
                        className="bg-transparent border border-[var(--border-color)] rounded px-3 py-2 text-[10px] font-black outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] text-gray-500 font-black uppercase">
                        End Date
                      </label>
                      <input
                        id="bt-end"
                        type="date"
                        defaultValue={new Date().toISOString().split("T")[0]}
                        className="bg-transparent border border-[var(--border-color)] rounded px-3 py-2 text-[10px] font-black outline-none"
                      />
                    </div>
                    <button
                      onClick={async () => {
                        setLoading(true);
                        try {
                          const strategyVal = document.getElementById("bt-strategy").value;
                          const isCustom = strategyVal.startsWith("custom:");
                          
                          const cleanSymbol = selectedStock.symbol.split("-")[0].split("_")[0];
                          let yahooSymbol = cleanSymbol + ".NS";
                          
                          if (cleanSymbol === "NIFTY") yahooSymbol = "^NSEI";
                          if (cleanSymbol === "BANKNIFTY") yahooSymbol = "^NSEBANK";
                          if (cleanSymbol === "FINNIFTY") yahooSymbol = "NIFTY_FIN_SERVICE.NS";

                          let params = {
                            symbol: yahooSymbol,
                            timeframe: document.getElementById("bt-tf").value,
                            startDate:
                              document.getElementById("bt-start").value,
                            endDate: document.getElementById("bt-end").value,
                            initialCapital:
                              document.getElementById("bt-capital").value,
                            quantity: document.getElementById("bt-qty").value,
                          };

                          let endpoint = "http://localhost:3000/api/strategy/backtest";
                          
                          if (isCustom) {
                            const scriptId = strategyVal.split(":")[1];
                            const script = customScripts.find(s => s.id === scriptId);
                            params.code = script.code;
                            endpoint = "http://localhost:3000/api/scripts/backtest";
                          } else {
                            params.strategyName = strategyVal;
                          }

                          const res = await axios.post(endpoint, params);
                          setBacktestData(res.data.data);
                        } catch (e) {
                          const errorMsg = e.response?.data?.error || e.message;
                          alert(`Backtest Failed: ${errorMsg}`);
                        }
                        setLoading(false);
                      }}
                      className="bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-black px-6 py-2 rounded shadow-lg transition-all active:scale-95 ml-auto"
                    >
                      {loading ? "RUNNING..." : "RUN BACKTEST"}
                    </button>
                  </div>

                  {backtestData?.stats ? (
                    <div className="flex-1 flex flex-col overflow-hidden">
                      <div className="h-[650px] min-h-[500px] bg-transparent border-b border-[var(--border-color)] relative">
                        <div className="absolute top-4 left-6 z-10">
                          <span className="text-[10px] font-black text-gray-500 uppercase tracking-[0.3em]">
                            Strategy Visualization
                          </span>
                        </div>
                        <BacktestChart
                          data={backtestData.candles}
                          trades={backtestData.trades}
                          theme={theme}
                        />
                      </div>

                      <div className="grid grid-cols-4 gap-4 p-6 border-b border-gray-800 bg-gray-900/10">
                        <div className="bg-gray-900/40 p-4 rounded-xl border border-gray-800">
                          <div className="text-[8px] text-gray-500 font-black uppercase mb-1">
                            Net Profit
                          </div>
                          <div
                            className={`text-xl font-black ${backtestData.stats.netProfit >= 0 ? "text-green-500" : "text-red-500"}`}
                          >
                            ₹{backtestData.stats.netProfit.toFixed(2)}
                          </div>
                        </div>
                        <div className="bg-gray-900/40 p-4 rounded-xl border border-gray-800">
                          <div className="text-[8px] text-gray-500 font-black uppercase mb-1">
                            ROI
                          </div>
                          <div
                            className={`text-xl font-black ${backtestData.stats.roi >= 0 ? "text-green-500" : "text-red-500"}`}
                          >
                            {backtestData.stats.roi.toFixed(2)}%
                          </div>
                        </div>
                        <div className="bg-gray-900/40 p-4 rounded-xl border border-gray-800">
                          <div className="text-[8px] text-gray-500 font-black uppercase mb-1">
                            Win Rate
                          </div>
                          <div className="text-xl font-black text-blue-500">
                            {backtestData.stats.winRate.toFixed(1)}%
                          </div>
                        </div>
                        <div className="bg-gray-900/40 p-4 rounded-xl border border-gray-800">
                          <div className="text-[8px] text-gray-500 font-black uppercase mb-1">
                            Total Trades
                          </div>
                          <div className="text-xl font-black text-purple-500">
                            {backtestData.stats.totalTrades}
                          </div>
                        </div>
                      </div>
                      <div className="flex-1 overflow-auto">
                        <table className="w-full text-left text-[10px]">
                          <thead className="sticky top-0 bg-[#0f172a] text-gray-500 font-black uppercase tracking-widest py-3 border-b border-gray-800">
                            <tr>
                              <th className="px-6 py-3">Entry Time</th>
                              <th className="px-6 py-3">Exit Time</th>
                              <th className="px-4 py-3 text-center">Type</th>
                              <th className="px-6 py-3">Entry Px</th>
                              <th className="px-6 py-3">Exit Px</th>
                              <th className="px-6 py-3 text-right">P&L</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-800/30">
                            {backtestData.trades.map((t, idx) => (
                              <tr
                                key={idx}
                                className="hover:bg-white/5 transition-all"
                              >
                                <td className="px-6 py-3 text-gray-400 font-mono italic">
                                  {new Date(t.entryTime).toLocaleDateString()}{" "}
                                  {new Date(t.entryTime).toLocaleTimeString(
                                    [],
                                    { hour: "2-digit", minute: "2-digit" },
                                  )}
                                </td>
                                <td className="px-6 py-3 text-gray-500 font-mono italic">
                                  {new Date(t.exitTime).toLocaleDateString()}{" "}
                                  {new Date(t.exitTime).toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </td>
                                <td className="px-4 py-3 text-center">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[9px] font-black ${t.side === "BUY" ? "bg-green-500/10 text-green-500" : "bg-red-500/10 text-red-500"}`}
                                  >
                                    {t.side}
                                  </span>
                                </td>
                                <td className="px-6 py-3 font-bold text-gray-300">
                                  ₹{t.entryPrice.toFixed(2)}
                                </td>
                                <td className="px-6 py-3 font-bold text-gray-300">
                                  ₹{t.exitPrice.toFixed(2)}
                                </td>
                                <td
                                  className={`px-6 py-3 text-right font-black ${t.pnl >= 0 ? "text-green-500" : "text-red-500"}`}
                                >
                                  {t.pnl >= 0 ? "+" : ""}₹{t.pnl.toFixed(2)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-gray-600 gap-4 opacity-30">
                      <Coins className="w-16 h-16" />
                      <p className="text-[10px] font-black uppercase tracking-[0.5em]">
                        Enter parameters to simulate strategy
                      </p>
                    </div>
                  )}
                </div>
              ) : activeTab === "pine" ? (
                <StrategyLab 
                  selectedStock={selectedStock}
                  theme={theme}
                />
              ) : (
                <div className="h-full flex flex-col items-center justify-center bg-gray-900/30 rounded-2xl border border-gray-800 border-dashed opacity-30">
                  <LayoutDashboard className="w-16 h-16 mb-4" />
                  <p className="text-xs font-black uppercase tracking-[0.5em]">
                    {activeTab} system empty
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-gray-600 gap-6 opacity-20 bg-gradient-to-b from-[#0b1120] to-[#0f172a]">
            <Activity className="w-32 h-32" />
            <div className="text-center">
              <h1 className="text-2xl font-black uppercase tracking-[0.5em] mb-2">
                Terminal Standby
              </h1>
              <p className="text-[10px] font-bold uppercase tracking-widest">
                Select an instrument from the sidebar to begin
              </p>
            </div>
          </div>
        )}
      </main>

      {showTrade && selectedStock && (
        <TradePanel
          stock={selectedStock}
          onClose={() => setShowTrade(false)}
          tabData={tabData}
          customScripts={customScripts}
        />
      )}
    </div>
  );
};

export default Dashboard;
