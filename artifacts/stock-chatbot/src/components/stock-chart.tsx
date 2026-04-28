import { useEffect, useState, memo } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { TrendingUp, TrendingDown, Loader2, AlertCircle } from "lucide-react";

interface ChartPoint {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface ChartData {
  symbol: string;
  points: ChartPoint[];
}

type Range = "1M" | "3M" | "6M" | "MAX";

const RANGE_DAYS: Record<Range, number> = {
  "1M": 22,
  "3M": 66,
  "6M": 132,
  MAX: 100000,
};

interface StockChartProps {
  symbol: string;
}

export const StockChart = memo(({ symbol }: StockChartProps) => {
  const [data, setData] = useState<ChartData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<Range>("3M");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const base = import.meta.env.BASE_URL || "/";
    fetch(`${base}api/openai/chart/${encodeURIComponent(symbol)}`)
      .then(async (r) => {
        if (!r.ok) {
          const j = await r.json().catch(() => ({}));
          throw new Error(j.error || `HTTP ${r.status}`);
        }
        return r.json();
      })
      .then((d: ChartData) => {
        if (!cancelled) setData(d);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [symbol]);

  if (loading) {
    return (
      <div className="my-4 rounded-xl border border-border/50 bg-card/40 p-6 flex items-center justify-center min-h-[260px]">
        <Loader2 className="w-5 h-5 animate-spin text-primary mr-2" />
        <span className="text-sm text-muted-foreground">
          Loading chart for {symbol}…
        </span>
      </div>
    );
  }

  if (error || !data || data.points.length === 0) {
    return (
      <div className="my-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-destructive mt-0.5 shrink-0" />
        <div className="text-sm">
          <div className="font-semibold text-destructive">
            Couldn't load chart for {symbol}
          </div>
          <div className="text-muted-foreground mt-0.5">
            {error || "No data available."}
          </div>
        </div>
      </div>
    );
  }

  const sliced = data.points.slice(-RANGE_DAYS[range]);
  const first = sliced[0]?.close ?? 0;
  const last = sliced[sliced.length - 1]?.close ?? 0;
  const change = last - first;
  const pct = first ? (change / first) * 100 : 0;
  const isUp = change >= 0;
  const lineColor = isUp ? "hsl(142, 76%, 45%)" : "hsl(0, 75%, 60%)";
  const gradId = `grad-${symbol}-${range}`;

  return (
    <div className="my-4 rounded-xl border border-border/50 bg-card/60 p-4 shadow-sm">
      <div className="flex items-start justify-between mb-3 gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold text-lg text-foreground">
              {data.symbol}
            </span>
            <span className="text-xs text-muted-foreground uppercase tracking-wider">
              Daily close
            </span>
          </div>
          <div className="flex items-baseline gap-3 mt-1">
            <span className="text-2xl font-bold tabular-nums text-foreground">
              ${last.toFixed(2)}
            </span>
            <span
              className={
                "flex items-center gap-1 text-sm font-semibold tabular-nums " +
                (isUp ? "text-success" : "text-destructive")
              }
            >
              {isUp ? (
                <TrendingUp className="w-4 h-4" />
              ) : (
                <TrendingDown className="w-4 h-4" />
              )}
              {isUp ? "+" : ""}
              {change.toFixed(2)} ({isUp ? "+" : ""}
              {pct.toFixed(2)}%)
            </span>
            <span className="text-xs text-muted-foreground">over {range}</span>
          </div>
        </div>

        <div className="flex gap-1 bg-secondary/40 rounded-md p-0.5 text-xs">
          {(Object.keys(RANGE_DAYS) as Range[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={
                "px-2.5 py-1 rounded font-medium transition-colors " +
                (range === r
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground")
              }
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      <div className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={sliced}
            margin={{ top: 5, right: 8, left: -8, bottom: 0 }}
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={lineColor} stopOpacity={0.35} />
                <stop offset="100%" stopColor={lineColor} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="hsl(var(--border))"
              opacity={0.25}
              vertical={false}
            />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              tickLine={false}
              axisLine={false}
              minTickGap={32}
              tickFormatter={(d: string) => d.slice(5)}
            />
            <YAxis
              domain={["auto", "auto"]}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => `$${v.toFixed(0)}`}
              width={50}
            />
            <Tooltip
              contentStyle={{
                background: "hsl(var(--card))",
                border: "1px solid hsl(var(--border))",
                borderRadius: 8,
                fontSize: 12,
              }}
              labelStyle={{ color: "hsl(var(--muted-foreground))" }}
              formatter={(value: number) => [`$${value.toFixed(2)}`, "Close"]}
            />
            <Area
              type="monotone"
              dataKey="close"
              stroke={lineColor}
              strokeWidth={2}
              fill={`url(#${gradId})`}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
});
StockChart.displayName = "StockChart";
