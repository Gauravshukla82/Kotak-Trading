const express = require("express");
const axios = require("axios");
const qs = require("qs");
const router = express.Router();
const { getProxyAgent } = require("../utils/proxy");

// Place Quick Order (Kotak Neo Trade API V2)
router.post("/place", async (req, res) => {
  const {
    baseUrl,
    token,
    sid,
    exchange,
    symbol,
    quantity,
    price,
    orderType,
    transactionType,
    product,
  } = req.body;

  try {
    const httpsAgent = getProxyAgent();
    const cleanBaseUrl = baseUrl.startsWith("http") ? baseUrl : `https://${baseUrl}`;
    
    // Exact Segment Mapping as per documentation
    const ex = (exchange || "").toUpperCase();
    let segment = "nse_cm"; 
    if (ex === "NSE" || ex === "NSE_CM") segment = "nse_cm";
    else if (ex === "BSE" || ex === "BSE_CM") segment = "bse_cm";
    else if (ex === "NFO" || ex === "NSE_FO") segment = "nse_fo";
    else if (ex === "BFO" || ex === "BSE_FO") segment = "bse_fo";
    else if (ex === "MCX" || ex === "MCX_FO") segment = "mcx_fo";
    else if (ex === "CDS" || ex === "CDE_FO") segment = "cde_fo";
    
    // If it's an option but segment was set to CM, force to FO
    if ((symbol.includes("CE") || symbol.includes("PE")) && segment.endsWith("_cm")) {
      segment = segment.replace("_cm", "_fo");
    }

    // Auto-fix Equity symbols (add -EQ suffix if missing for CM segments)
    let finalSymbol = symbol.trim();
    if (segment.endsWith("_cm") && !finalSymbol.includes("-") && !finalSymbol.includes("_")) {
      finalSymbol = `${finalSymbol}-EQ`;
    }

    // Auto-fix Product Code (CNC is not allowed for derivatives)
    let finalProduct = (product || "MIS").toUpperCase();
    if (segment.endsWith("_fo") && finalProduct === "CNC") {
      finalProduct = "NRML";
    }

    const jData = {
      am: "NO",
      dq: "0",
      es: segment,
      mp: "0",
      pc: finalProduct,
      pf: "N",
      pr: orderType === "LMT" ? String(price) : "0",
      pt: orderType === "LMT" ? "L" : "MKT",
      qt: String(quantity),
      rt: "DAY",
      tp: "0",
      ts: finalSymbol,
      tt: transactionType.toUpperCase(),
      // Match example request body exactly
      sot: "", slt: "", slv: "", sov: "", tlt: "", lat: "LTP", tsv: "" 
    };

    const body = `jData=${encodeURIComponent(JSON.stringify(jData))}`;

    // Documentation shows headers with specific case
    const headers = {
      'Auth': token,
      'Sid': sid,
      'Authorization': process.env.KOTAK_API_ACCESS_TOKEN,
      'neo-fin-key': 'neotradeapi',
      'Content-Type': 'application/x-www-form-urlencoded',
      'accept': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
    };

    console.log(`🚀 PLACING ORDER: ${finalSymbol} (${segment}) [${finalProduct}]`);
    console.log("Headers being sent:", JSON.stringify({ ...headers, Auth: "[JWT]", Authorization: "[KEY]" }, null, 2));

    const response = await axios.post(`${cleanBaseUrl}/quick/order/rule/ms/place`, body, { 
      httpsAgent,
      headers 
    });

    console.log("✅ Kotak Response:", response.data);

    if (response.data.stat === "Ok") {
      res.json({ status: "success", data: response.data });
    } else {
      res.status(response.data.stCode === 100008 ? 401 : 400).json({ 
        status: "error", 
        message: response.data.emsg || "Order Rejected",
        stCode: response.data.stCode,
        debug: response.data
      });
    }
  } catch (err) {
    console.error("❌ Quick Order Error:", err.response?.data || err.message);
    res.status(500).json({ 
      status: "error", 
      message: err.response?.data?.emsg || "Connection failure",
      details: err.response?.data 
    });
  }
});

// Books & Trades
router.get("/book", async (req, res) => {
  const { baseUrl, token, sid } = req.query;
  try {
    const httpsAgent = getProxyAgent();
    const cleanBaseUrl = (baseUrl || "").startsWith("http") ? baseUrl : `https://${baseUrl}`;
    const response = await axios.get(`${cleanBaseUrl}/quick/user/orders`, {
      httpsAgent,
      headers: { 'Auth': token, 'Sid': sid, 'sid': sid, 'neo-fin-key': 'neotradeapi', 'accept': 'application/json' }
    });
    const orders = response.data.data || [];
    if (orders.length > 0) {
      console.log("📑 SAMPLE ORDER FIELDS:", Object.keys(orders[0]));
      console.log("📑 SAMPLE ORDER DATA:", orders[0]);
    }
    res.json({ status: "success", data: orders });
  } catch (err) {
    console.error("Order Book Error:", err.response?.data || err.message);
    res.status(500).json({ error: "Fetch Book Failed" });
  }
});

router.get("/trades", async (req, res) => {
  const { baseUrl, token, sid } = req.query;
  try {
    const httpsAgent = getProxyAgent();
    const cleanBaseUrl = (baseUrl || "").startsWith("http") ? baseUrl : `https://${baseUrl}`;
    const response = await axios.get(`${cleanBaseUrl}/quick/user/trades`, {
      httpsAgent,
      headers: { 'Auth': token, 'Sid': sid, 'sid': sid, 'neo-fin-key': 'neotradeapi', 'accept': 'application/json' }
    });
    res.json({ status: "success", data: response.data.data || [] });
  } catch (err) {
    console.error("Trade Book Error:", err.response?.data || err.message);
    res.status(500).json({ error: "Fetch Trades Failed" });
  }
});

router.get("/positions", async (req, res) => {
  const { baseUrl, token, sid } = req.query;
  try {
    const httpsAgent = getProxyAgent();
    const cleanBaseUrl = (baseUrl || "").startsWith("http") ? baseUrl : `https://${baseUrl}`;
    const response = await axios.get(`${cleanBaseUrl}/quick/user/positions`, {
      httpsAgent,
      headers: { 'Auth': token, 'Sid': sid, 'sid': sid, 'neo-fin-key': 'neotradeapi', 'accept': 'application/json' }
    });
    res.json({ status: "success", data: response.data.data || [] });
  } catch (err) {
    console.error("Positions Error:", err.response?.data || err.message);
    res.status(500).json({ error: "Fetch Positions Failed" });
  }
});

module.exports = router;
