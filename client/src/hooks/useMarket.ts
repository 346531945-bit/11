import { useState, useEffect } from 'react';
import type { Market } from '@shared/api.interface';
import { MARKETS } from '@shared/api.interface';

const STORAGE_KEY = 'app_market';

export function useMarket() {
  const [market, setMarket] = useState<Market>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return (MARKETS as readonly string[]).includes(saved || '')
        ? (saved as Market)
        : 'vn';
    } catch {
      return 'vn';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, market);
    } catch {
      // ignore storage errors
    }
  }, [market]);

  return { market, setMarket };
}
