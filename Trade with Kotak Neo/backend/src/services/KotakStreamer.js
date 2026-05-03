const io = require("socket.io-client");
const { getProxyAgent } = require("../utils/proxy");

class KotakStreamer {
  constructor() {
    this.connections = new Map(); // Map of token -> socket
    this.subscriptions = new Map(); // Map of socket -> Set of tokens
  }

  getSocket(token) {
    if (this.connections.has(token)) {
      return this.connections.get(token);
    }

    const httpsAgent = getProxyAgent();

    console.log(
      "🔌 Connecting to Kotak Streamer for token:",
      token.slice(0, 10) + "...",
    );
    const socket = io("https://wstreamer.kotaksecurities.com", {
      path: "/feed/",
      query: { access_token: token },
      transports: ["websocket"],
      agent: httpsAgent,
      reconnection: true,
      reconnectionAttempts: 5,
    });

    socket.on("connect", () => {
      console.log("✅ Connected to Kotak Streamer");
    });

    socket.on("error", (err) => {
      console.error("❌ Kotak Streamer Error:", err);
    });

    this.connections.set(token, socket);
    return socket;
  }

  subscribe(userToken, instrumentToken, exchange, symbol, onTick) {
    const socket = this.getSocket(userToken);

    // Kotak Segment mapping
    const segmentMap = {
      NSE: "nse_cm",
      NFO: "nse_fo",
      BSE: "bse_cm",
      BSE_FO: "bse_fo",
    };
    const insttoken = segmentMap[exchange] || exchange.toLowerCase();

    console.log(
      `📡 Subscribing to ${instrumentToken} on ${insttoken} for ${symbol || "unknown"}`,
    );
    socket.emit("pageload", {
      inputtoken: instrumentToken.toString(),
      insttoken: insttoken,
    });

    // Listen for messages from Kotak and relay to our frontend
    const messageHandler = (data) => {
      try {
        const ticks = Array.isArray(data) ? data : [data];
        ticks.forEach((tick) => {
          // Kotak fields: ltp (Last Traded Price), tk (Token), v (Volume), etc.
          if (tick && tick.tk == instrumentToken) {
            // console.log(`📈 TICK for ${instrumentToken}: ${tick.ltp}`);
            onTick({
              price: parseFloat(tick.ltp),
              volume: parseFloat(tick.v),
              time: Math.floor(Date.now() / 1000),
              token: tick.tk,
            });
          }
        });
      } catch (e) {
        // console.error("Error parsing Kotak tick:", e);
      }
    };

    socket.on("message", messageHandler);

    return () => {
      // Unsubscribe logic (Kotak doesn't always have a direct "unsubscribe" emit for single tokens,
      // sometimes you just stop listening or disconnect)
      socket.off("message", messageHandler);
    };
  }
}

module.exports = new KotakStreamer();
