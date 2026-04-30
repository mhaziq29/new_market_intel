import { memo, useEffect, useState } from "react";
import { Star, Loader2, X, TrendingUp, TrendingDown } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  YAxis,
} from "recharts";
import { useWatchlist } from "@/hooks/use-watchlist";

interface WatchlistItem {
  symbol: string;
  price?: number;
  change?: number;
  pct?: number;
  asOf?: string;
  spark?: number[];
  error?: string;
}

interface WatchlistSectionProps {
  onSelect?: (symbol: string) => void;
}

export const WatchlistSection = memo(({ onSelect }: WatchlistSectionProps) => {
  const { symbols, remove } = useWatchlist();
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (symbols.length === 0) {
      setItems([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const base = import.meta.env.BASE_URL || "/";
    fetch(`${base}api/openai/watchlist?symbols=${encodeURIComponent(symbols.join(","))}`)
      .then((r) => r.json())
      .then((d: { items: WatchlistItem[] }) => {
        if (!cancelled) setItems(Array.isArray(d.items) ? d.items : []);
      })
      .catch(() => {
        if (!cancelled) setItems(symbols.map((s) => ({ symbol: s, error: "Failed" })));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [symbols.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  if (symbols.length === 0) return null;

  return (
    <div className="w-full max-w-3xl mb-10">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Star className="w-4 h-4 text-primary fill-primary" />
          <h3 className="text-sm font-semibold tracking-wide uppercase text-muted-foreground">
            Your Watchlist
          </h3>
          {loading && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
        </div>
        <span className="text-[11px] text-muted-foreground/60">
          {symbols.length} {symbols.length === 1 ? "ticker" : "tickers"}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {items.map((item) => {
          const isUp = (item.change ?? 0) >= 0;
          const lineColor = isUp ? "hsl(142, 76%, 45%)" : "hsl(0, 75%, 60%)";
          const sparkData = (item.spark ?? []).map((v, i) => ({ i, v }));
          return (
            <div
              key={item.symbol}
              className="group relative rounded-xl border border-border/40 bg-card/40 hover:bg-card/70 hover:border-primary/40 transition-colors p-3 cursor-pointer"
              onClick={() => onSelect?.(item.symbol)}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  remove(item.symbol);
                }}
                className="absolute top-1.5 right-1.5 p-1 rounded-md text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-opacity"
                aria-label={`Remove ${item.symbol}`}
              >
                <X className="w-3 h-3" />
              </button>

              <div className="flex items-start justify-between mb-1">
                <div>
                  <div className="font-mono font-bold text-sm text-foreground">
                    {item.symbol}
                  </div>
                  {item.error ? (
                    <div className="text-[11px] text-destructive/80 mt-0.5">{item.error}</div>
                  ) : (
                    <div className="text-base font-semibold tabular-nums text-foreground mt-0.5">
                      ${item.price?.toFixed(2) ?? "—"}
                    </div>
                  )}
                </div>
                {!item.error && item.pct !== undefined && (
                  <div
                    className={
                      "flex items-center gap-0.5 text-xs font-semibold tabular-nums " +
                      (isUp ? "text-success" : "text-destructive")
                    }
                  >
                    {isUp ? (
                      <TrendingUp className="w-3 h-3" />
                    ) : (
                      <TrendingDown className="w-3 h-3" />
                    )}
                    {isUp ? "+" : ""}
                    {item.pct.toFixed(2)}%
                  </div>
                )}
              </div>

              {sparkData.length > 1 && (
                <div className="h-10 -mx-1 mt-1 opacity-90">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={sparkData} margin={{ top: 2, right: 2, left: 2, bottom: 2 }}>
                      <YAxis hide domain={["dataMin", "dataMax"]} />
                      <Line
                        type="monotone"
                        dataKey="v"
                        stroke={lineColor}
                        strokeWidth={1.5}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});
WatchlistSection.displayName = "WatchlistSection";
