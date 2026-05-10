import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { useStore } from "../store/useStore";
import { Shield, ArrowRight, Loader2 } from "lucide-react";

const Login = () => {
  const [mobileNumber, setMobileNumber] = useState("");
  const [ucc, setUcc] = useState("");
  const [mpin, setMpin] = useState("");
  const [totp, setTotp] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const loginUser = useStore((state) => state.loginUser);
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await axios.post("http://localhost:3000/auth/login", {
        mobileNumber,
        ucc,
        mpin,
        totp,
      });
      if (res.data?.status === "success") {
        const fullData = {
          ...res.data.data.user,
          tradingToken: res.data.data.tradingToken,
          tradingSid: res.data.data.tradingSid,
          baseUrl: res.data.data.baseUrl,
        };
        loginUser(fullData);
        navigate("/dashboard");
      }
    } catch (err) {
      setError(err.response?.data?.error || "Failed to authenticate");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-screen w-full items-center justify-center bg-[var(--color-background)] relative overflow-hidden">
      {/* Background decorations */}
      <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-indigo-600/20 rounded-full blur-[100px] pointer-events-none" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-purple-600/20 rounded-full blur-[100px] pointer-events-none" />

      <div className="z-10 w-full max-w-md p-8 glass-panel rounded-2xl shadow-2xl transition-all duration-300 hover:shadow-indigo-500/10">
        <div className="flex justify-center mb-6">
          <div className="p-3 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl shadow-lg shadow-indigo-500/30">
            <Shield className="w-8 h-8 text-white" />
          </div>
        </div>

        <h2 className="text-3xl font-bold text-center mb-2 bg-clip-text text-transparent bg-gradient-to-r from-white to-gray-400">
          Kotak Neo Access
        </h2>
        <p className="text-[var(--color-text-muted)] text-center mb-8">
          Secure terminal portal
        </p>

        {error && (
          <div className="mb-4 p-3 bg-red-500/20 border border-red-500/50 rounded-lg text-red-200 text-sm text-center animate-pulse">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1 text-gray-300">
              Mobile Number (with +91)
            </label>
            <input
              type="text"
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value)}
              className="w-full px-4 py-2 bg-[var(--color-card)]/50 border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all text-white placeholder-gray-500"
              placeholder="+919876543210"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 text-gray-300">
              UCC (Client Code)
            </label>
            <input
              type="text"
              value={ucc}
              onChange={(e) => setUcc(e.target.value)}
              className="w-full px-4 py-2 bg-[var(--color-card)]/50 border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all text-white placeholder-gray-500"
              placeholder="e.g. AB123"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 text-gray-300">
              6-Digit MPIN
            </label>
            <input
              type="password"
              value={mpin}
              onChange={(e) => setMpin(e.target.value)}
              className="w-full px-4 py-2 bg-[var(--color-card)]/50 border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/50 transition-all text-white placeholder-gray-500"
              placeholder="••••••"
              maxLength={6}
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 text-gray-300">
              TOTP (Google Auth)
            </label>
            <input
              type="text"
              value={totp}
              onChange={(e) => setTotp(e.target.value)}
              className="w-full px-4 py-2 bg-[var(--color-card)]/50 border border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all text-white placeholder-gray-500 tracking-widest text-center font-mono font-bold"
              placeholder="123456"
              maxLength={6}
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full relative group overflow-hidden bg-gradient-to-r from-indigo-500 to-purple-600 text-white font-semibold py-3 rounded-xl transition-all duration-300 hover:shadow-lg hover:shadow-purple-500/30 flex justify-center items-center gap-2"
          >
            <div className="absolute inset-0 w-full h-full bg-white/20 scale-x-0 group-hover:scale-x-100 origin-left transition-transform duration-300 ease-out" />
            <span className="relative z-10 flex items-center gap-2">
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" /> Authenticating...
                </>
              ) : (
                <>
                  Connect Terminal{" "}
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </>
              )}
            </span>
          </button>
        </form>

        <p className="mt-4 text-xs text-center text-gray-500">
          Uses Kotak Trade API Sequence.{" "}
          <code className="bg-gray-800 px-1 rounded text-indigo-400">.env</code>{" "}
          must contain KOTAK_API_ACCESS_TOKEN.
        </p>
      </div>
    </div>
  );
};

export default Login;
