import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "marketintel.watchlist.v1";
const EVENT_NAME = "marketintel:watchlist-changed";

function readStored(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s) => typeof s === "string")
      .map((s: string) => s.toUpperCase())
      .filter((s) => /^[A-Z]{1,5}$/.test(s));
  } catch {
    return [];
  }
}

function writeStored(symbols: string[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(symbols));
  window.dispatchEvent(new CustomEvent(EVENT_NAME));
}

/**
 * Persistent ticker watchlist stored in localStorage.
 * Cross-component sync handled via a custom window event.
 */
export function useWatchlist() {
  const [symbols, setSymbols] = useState<string[]>(() => readStored());

  useEffect(() => {
    const sync = () => setSymbols(readStored());
    window.addEventListener(EVENT_NAME, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT_NAME, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const add = useCallback((symbol: string) => {
    const sym = symbol.toUpperCase();
    if (!/^[A-Z]{1,5}$/.test(sym)) return;
    const current = readStored();
    if (current.includes(sym)) return;
    writeStored([...current, sym].slice(0, 12));
  }, []);

  const remove = useCallback((symbol: string) => {
    const sym = symbol.toUpperCase();
    const current = readStored();
    writeStored(current.filter((s) => s !== sym));
  }, []);

  const toggle = useCallback((symbol: string) => {
    const sym = symbol.toUpperCase();
    if (!/^[A-Z]{1,5}$/.test(sym)) return;
    const current = readStored();
    if (current.includes(sym)) writeStored(current.filter((s) => s !== sym));
    else writeStored([...current, sym].slice(0, 12));
  }, []);

  const has = useCallback((symbol: string) => symbols.includes(symbol.toUpperCase()), [symbols]);

  return { symbols, add, remove, toggle, has };
}
