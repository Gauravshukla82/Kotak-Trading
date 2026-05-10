const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const morgan = require("morgan");
const YahooFinance = require("yahoo-finance2").default;
const yahooFinance = new YahooFinance();
require("dotenv").config();

console.log("🚀 Starting backend...");
const authRoutes = require("./routes/auth");
const stocksRoutes = require("./routes/stocks");
const orderRoutes = require("./routes/orders");
const strategyRoutes = require("./routes/strategy");
const scriptRoutes = require("./routes/scripts");
console.log("✅ Routes loaded");
const autoTradeService = require("./services/AutoTradeService");
console.log("✅ AutoTradeService loaded");

const app = express();

app.use((req, res, next) => {
  if (req.path === "/api/orders/book" || req.path === "/api/orders/trades")
    return next();
  next();
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    methods: ["GET", "POST"],
  },
});

const PORT = process.env.PORT || 3000;

// Middleware
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    credentials: true,
  }),
);
app.use(express.json());
// Middleware to silence polling pings in console
app.use((req, res, next) => {
  if (req.path === "/api/orders/book" || req.path === "/api/orders/trades") {
    return next(); // Skip logging
  }
  next();
});

app.use(morgan("dev"));

// Routes
app.use("/api/strategy", strategyRoutes);
app.use("/api/scripts", scriptRoutes);
app.use("/auth", authRoutes);
app.use("/api/stocks", stocksRoutes);
app.use("/api/orders", orderRoutes);

console.log("🔌 Loading KotakStreamer...");
const KotakStreamer = require("./services/KotakStreamer");
console.log("✅ KotakStreamer loaded");

// WebSocket Logic for Moving Candles and Watchlist updates
io.on("connection", (socket) => {
  const subscriptions = new Set();
  const kotakCleanups = new Map(); // token -> cleanup function
  let tickInterval;

  socket.on("subscribe", (data) => {
    // data can be a string (symbol) or an object { symbol, token, instrumentToken, exchange }
    const symbol = typeof data === "string" ? data : data.symbol;
    if (!symbol) return;

    if (typeof data === "object" && data.token && data.instrumentToken) {
      // Use Kotak Streamer
      const cleanup = KotakStreamer.subscribe(
        data.token,
        data.instrumentToken,
        data.exchange || "NSE",
        symbol,
        (tick) => {
          const payload = {
            symbol: symbol,
            price: tick.price,
            time: tick.time,
          };
          socket.emit("price-update", payload);

          // Pipe to Auto-Trade Engine (using session from subscription)
          autoTradeService.processTick(symbol, payload, {
            token: data.token,
            sid: data.sid || "DUMMY_SID",
            baseUrl: "https://e21.kotaksecurities.com",
          });
        },
      );
      kotakCleanups.set(symbol, cleanup);
    } else {
      // Use Yahoo Fallback
      subscriptions.add(symbol);
      startBroadcasting();
    }
  });

  socket.on("unsubscribe", (symbol) => {
    subscriptions.delete(symbol);
    if (kotakCleanups.has(symbol)) {
      kotakCleanups.get(symbol)();
      kotakCleanups.delete(symbol);
    }
  });

  const startBroadcasting = () => {
    if (tickInterval) return;

    tickInterval = setInterval(async () => {
      if (subscriptions.size === 0) {
        clearInterval(tickInterval);
        tickInterval = null;
        return;
      }

      for (const symbol of subscriptions) {
        try {
          const querySymbol =
            symbol.startsWith("^") || symbol.includes(".")
              ? symbol
              : `${symbol}.NS`;
          const quote = await yahooFinance.quote(querySymbol);
          const payload = {
            symbol,
            price: quote.regularMarketPrice,
            time: Math.floor(Date.now() / 1000),
          };
          socket.emit("price-update", payload);

          // Pipe Yahoo ticks to Auto-Trade (if session is available elsewhere)
          // In real use, Yahoo fallback won't have a token unless user is logged in
          autoTradeService.processTick(symbol, payload, {
            token: "FALLBACK",
            baseUrl: "https://e21.kotaksecurities.com",
          });
        } catch (e) {}
      }
    }, 5000);
  };

  socket.on("disconnect", () => {
    clearInterval(tickInterval);
    kotakCleanups.forEach((cleanup) => cleanup());
    kotakCleanups.clear();
  });
});

app.get("/health", (req, res) => {
  res
    .status(200)
    .json({ status: "ok", message: "Backend with WebSocket is running" });
});

server.listen(PORT, () => {
  console.log(`Server is running on port ${PORT} with WebSocket support`);
});
