const express = require("express");
const axios = require("axios");
const router = express.Router();
const { getProxyAgent } = require("../utils/proxy");

// Live Kotak Neo Trade API Two-Step Login Proxy
router.post("/login", async (req, res) => {
  const { mobileNumber, ucc, totp, mpin } = req.body;

  if (!mobileNumber || !ucc || !totp || !mpin) {
    return res
      .status(400)
      .json({ error: "Mobile Number, UCC, TOTP, and MPIN are all required" });
  }

  try {
    const accessToken = process.env.KOTAK_API_ACCESS_TOKEN;
    const httpsAgent = getProxyAgent();

    if (!accessToken) {
      return res
        .status(500)
        .json({ error: "Missing KOTAK_API_ACCESS_TOKEN in backend .env" });
    }

    // Step 2a: Generate VIEW_TOKEN using TOTP
    const viewTokenResponse = await axios.post(
      "https://mis.kotaksecurities.com/login/1.0/tradeApiLogin",
      {
        mobileNumber,
        ucc,
        totp,
      },
      {
        httpsAgent,
        headers: {
          Authorization: accessToken,
          "neo-fin-key": "neotradeapi",
          "Content-Type": "application/json",
        },
      },
    );

    if (viewTokenResponse.data?.data?.status !== "success") {
      throw new Error("TOTP Verification Failed");
    }

    const { token: viewToken, sid: viewSid } = viewTokenResponse.data.data;

    // Step 2b: Validate MPIN to get TRADING_TOKEN
    const tradingTokenResponse = await axios.post(
      "https://mis.kotaksecurities.com/login/1.0/tradeApiValidate",
      {
        mpin,
      },
      {
        httpsAgent,
        headers: {
          Authorization: accessToken,
          "neo-fin-key": "neotradeapi",
          sid: viewSid,
          Auth: viewToken,
          "Content-Type": "application/json",
        },
      },
    );

    if (tradingTokenResponse.data?.data?.status !== "success") {
      throw new Error("MPIN Validation Failed");
    }

    const {
      token: tradingToken,
      sid: tradingSid,
      baseUrl,
    } = tradingTokenResponse.data.data;

    console.log("🔑 KOTAK LOGIN SUCCESS");
    console.log("VIEW SID:", viewSid);
    console.log("TRADING SID:", tradingSid);
    console.log("BASE URL:", baseUrl);

    return res.json({
      status: "success",
      data: {
        tradingToken,
        tradingSid,
        viewToken,
        viewSid,
        baseUrl,
        user: {
          ucc,
          mobileNumber,
        },
      },
    });
  } catch (err) {
    console.error("Kotak API Login Error:", err.response?.data || err.message);
    return res.status(401).json({
      error: "Kotak API Login Failed",
      details: err.response?.data?.message || err.message,
    });
  }
});

// Mock Status Endpoint
router.get("/status", (req, res) => {
  res.json({
    status: "success",
    data: {
      isAuthenticated: true,
    },
  });
});

module.exports = router;
