import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const useStore = create(
  persist(
    (set) => ({
      user: null,
      isAuthenticated: false,
      watchlist: [
        { symbol: '^NSEI', name: 'Nifty 50', segment: 'Index' },
        { symbol: '^NSEBANK', name: 'Bank Nifty', segment: 'Index' }
      ], 
      selectedStock: { symbol: '^NSEI', name: 'Nifty 50' },
      isLive: false,
      theme: 'dark',
      
      loginUser: (userData) => set({ user: userData, isAuthenticated: true }),
      logoutUser: () => {
        set({ user: null, isAuthenticated: false, selectedStock: null, isLive: false });
      },
      setLive: (val) => set({ isLive: val }),
      toggleTheme: () => set((state) => ({ theme: state.theme === 'dark' ? 'light' : 'dark' })),
      setSelectedStock: (stock) => set({ selectedStock: stock }),
      updateWatchlistPrice: (symbol, price) => set((state) => ({
        watchlist: state.watchlist.map(s => s.symbol === symbol ? { ...s, price } : s)
      })),
      addToWatchlist: (stock) => set((state) => ({ 
        watchlist: [...state.watchlist.filter(s => s.symbol !== stock.symbol), { ...stock, price: stock.price || 0 }] 
      })),
      removeFromWatchlist: (symbol) => set((state) => ({ 
        watchlist: state.watchlist.filter(s => s.symbol !== symbol) 
      })),
      clearWatchlist: () => set({ watchlist: [] }),
    }),
    {
      name: 'trading-app-storage',
    }
  )
);
