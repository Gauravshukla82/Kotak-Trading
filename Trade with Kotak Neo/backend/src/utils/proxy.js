const { SocksProxyAgent } = require("socks-proxy-agent");

/**
 * Returns a SOCKS5 proxy agent if USE_PROXY is set to true in .env.
 * This is used to route traffic through an AWS EC2 SSH Tunnel.
 */
const getProxyAgent = () => {
  if (process.env.USE_PROXY === "true") {
    const proxyUrl = process.env.PROXY_URL || "socks5://127.0.0.1:1080";
    console.log(`🌐 Routing traffic through proxy: ${proxyUrl}`);
    return new SocksProxyAgent(proxyUrl);
  }
  return null;
};

module.exports = { getProxyAgent };
