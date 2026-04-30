import { useEffect, useState, memo, useMemo } from "react";
import {
  ComposedChart,
  Area,
  Bar,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from "recharts";
import {
  TrendingUp,
  TrendingDown,
  Loader2,
  AlertCircle,
  Calendar,
  Star,
  Plus,
  X as XIcon,
  Sigma,
} from "lucide-react";
import { useWatchlist } from "@/hooks/use-watchlist";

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

type Range = "1M" | "3M" | "6M" | "1Y";

const RANGE_DAYS: Record<Range, number> = {
  "1M": 22,
  "3M": 66,
  "6M": 132,
  "1Y": 252,
};

interface CurrencyDef {
  code: string;
  symbol: string;
  label: string;
}

const CURRENCIES: CurrencyDef[] = [
  { code: "USD", symbol: "$", label: "US Dollar" },
  { code: "EUR", symbol: "€", label: "Euro" },
  { code: "GBP", symbol: "£", label: "British Pound" },
  { code: "JPY", symbol: "¥", label: "Japanese Yen" },
  { code: "INR", symbol: "₹", label: "Indian Rupee" },
  { code: "CAD", symbol: "C$", label: "Canadian Dollar" },
  { code: "AUD", symbol: "A$", label: "Australian Dollar" },
  { code: "CHF", symbol: "Fr", label: "Swiss Franc" },
  { code: "CNY", symbol: "¥", label: "Chinese Yuan" },
  { code: "HKD", symbol: "HK$", label: "Hong Kong Dollar" },
  { code: "SGD", symbol: "S$", label: "Singapore Dollar" },
  { code: "AED", symbol: "د.إ", label: "UAE Dirham" },
  { code: "BRL", symbol: "R$", label: "Brazilian Real" },
  { code: "ZAR", symbol: "R", label: "South African Rand" },
];

const FX_STORAGE_KEY = "marketintel.currency";

const COMPARE_COLORS = [
  "hsl(var(--primary))",
  "hsl(38, 92%, 60%)",
  "hsl(280, 70%, 65%)",
  "hsl(190, 80%, 55%)",
];

interface NextEarnings {
  reportDate: string;
  estimate: string | null;
  daysAway: number;
}

interface OverviewData {
  symbol: string;
  name?: string;
  sector?: string;
  industry?: string;
  marketCap?: string;
  peRatio?: string;
}

function sma(values: number[], window: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < window) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= window) sum -= values[i - window];
    if (i >= window - 1) out[i] = sum / window;
  }
  return out;
}

function formatVolume(v: number): string {
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}B`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return String(v);
}

function formatMarketCap(raw?: string): string | null {
  if (!raw) return null;
  const n = parseFloat(raw);
  if (!isFinite(n) || n <= 0) return null;
  if (n >= 1_000_000_000_000) return `$${(n / 1_000_000_000_000).toFixed(2)}T`;
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  return `$${n.toLocaleString()}`;
}

interface StockChartProps {
  symbol: string;
}

export const StockChart = memo(({ symbol }: StockChartProps) => {
  const [data, setData] = useState<ChartData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<Range>("3M");
  const [currency, setCurrency] = useState<string>(() => {
    if (typeof window === "undefined") return "USD";
    return window.localStorage.getItem(FX_STORAGE_KEY) || "USD";
  });
  const [fxRate, setFxRate] = useState<number>(1);
  const [fxLoading, setFxLoading] = useState(false);
  const [fxError, setFxError] = useState<string | null>(null);

  // Toggles
  const [showVolume, setShowVolume] = useState(true);
  const [showMA50, setShowMA50] = useState(false);
  const [showMA200, setShowMA200] = useState(false);
  const [compareMode, setCompareMode] = useState(false);

  // Compare data (peers)
  const [peers, setPeers] = useState<string[]>([]);
  const [comparePeers, setComparePeers] = useState<string[]>([]);
  const [compareData, setCompareData] = useState<Record<string, ChartPoint[]>>({});

  // Side data
  const [earnings, setEarnings] = useState<NextEarnings | null>(null);
  const [overview, setOverview] = useState<OverviewData | null>(null);

  const { has, toggle } = useWatchlist();
  const isWatched = has(symbol);

  // Fetch core daily series. Need full data when MA200 or 1Y range is active.
  const needsFull = showMA200 || range === "1Y";
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const base = import.meta.env.BASE_URL || "/";
    const url = `${base}api/openai/chart/${encodeURIComponent(symbol)}${needsFull ? "?full=1" : ""}`;
    fetch(url)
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
  }, [symbol, needsFull]);

  // Fetch FX
  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(FX_STORAGE_KEY, currency);
    }
    if (currency === "USD") {
      setFxRate(1);
      setFxError(null);
      setFxLoading(false);
      return;
    }
    let cancelled = false;
    setFxLoading(true);
    setFxError(null);
    const base = import.meta.env.BASE_URL || "/";
    fetch(`${base}api/openai/fx/${encodeURIComponent(currency)}`)
      .then(async (r) => {
        if (!r.ok) {
          const j = await r.json().catch(() => ({}));
          throw new Error(j.error || `HTTP ${r.status}`);
        }
        return r.json();
      })
      .then((d: { rate: number }) => {
        if (!cancelled) setFxRate(d.rate);
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setFxError(e.message);
          setFxRate(1);
        }
      })
      .finally(() => {
        if (!cancelled) setFxLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currency]);

  // Fetch peers + earnings + overview (lightweight, all cached server-side)
  useEffect(() => {
    let cancelled = false;
    const base = import.meta.env.BASE_URL || "/";
    fetch(`${base}api/openai/peers/${encodeURIComponent(symbol)}`)
      .then((r) => r.json())
      .then((d: { peers: string[] }) => {
        if (!cancelled) setPeers(Array.isArray(d.peers) ? d.peers : []);
      })
      .catch(() => {});
    fetch(`${base}api/openai/earnings/${encodeURIComponent(symbol)}`)
      .then((r) => r.json())
      .then((d: { next: NextEarnings | null }) => {
        if (!cancelled) setEarnings(d.next ?? null);
      })
      .catch(() => {});
    fetch(`${base}api/openai/overview/${encodeURIComponent(symbol)}`)
      .then(async (r) => (r.ok ? r.json() : null))
      .then((d: OverviewData | null) => {
        if (!cancelled && d) setOverview(d);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  // Fetch compare peers data on demand
  useEffect(() => {
    if (!compareMode || comparePeers.length === 0) return;
    let cancelled = false;
    const base = import.meta.env.BASE_URL || "/";
    const missing = comparePeers.filter((p) => !compareData[p]);
    if (missing.length === 0) return;
    Promise.all(
      missing.map((peer) =>
        fetch(`${base}api/openai/chart/${encodeURIComponent(peer)}`)
          .then(async (r) => (r.ok ? r.json() : null))
          .then((d: ChartData | null) => ({ peer, points: d?.points ?? [] }))
          .catch(() => ({ peer, points: [] as ChartPoint[] })),
      ),
    ).then((results) => {
      if (cancelled) return;
      setCompareData((prev) => {
        const next = { ...prev };
        for (const r of results) next[r.peer] = r.points;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [compareMode, comparePeers, compareData]);

  // Build chart data
  const chartRows = useMemo(() => {
    if (!data) return [];
    const sliced = data.points.slice(-RANGE_DAYS[range]);
    const closes = sliced.map((p) => p.close);
    const ma50 = sma(closes, 50);
    const ma200 = sma(closes, 200);

    if (compareMode && comparePeers.length > 0) {
      // Normalize: each ticker => % change from first day in the slice.
      // Build a date-keyed structure for the base symbol, then merge peers by date.
      const firstClose = sliced[0]?.close ?? 0;
      const rows = sliced.map((p, i) => {
        const row: Record<string, any> = {
          date: p.date,
          basePct: firstClose ? ((p.close - firstClose) / firstClose) * 100 : 0,
          volume: p.volume,
          ma50: ma50[i] ? ((ma50[i]! - firstClose) / firstClose) * 100 : null,
          ma200: ma200[i] ? ((ma200[i]! - firstClose) / firstClose) * 100 : null,
        };
        for (const peer of comparePeers) {
          const peerSeries = compareData[peer] ?? [];
          if (peerSeries.length === 0) {
            row[`peer_${peer}`] = null;
            continue;
          }
          // Use the slice of peer data aligned by date >= sliced[0].date
          const peerSliced = peerSeries.filter((pp) => pp.date >= sliced[0].date);
          const peerFirst = peerSliced[0]?.close ?? 0;
          const match = peerSliced.find((pp) => pp.date === p.date);
          row[`peer_${peer}`] = match && peerFirst
            ? ((match.close - peerFirst) / peerFirst) * 100
            : null;
        }
        return row;
      });
      return rows;
    }

    return sliced.map((p, i) => ({
      date: p.date,
      close: p.close * fxRate,
      volume: p.volume,
      ma50: ma50[i] != null ? ma50[i]! * fxRate : null,
      ma200: ma200[i] != null ? ma200[i]! * fxRate : null,
    }));
  }, [data, range, fxRate, compareMode, comparePeers, compareData]);

  if (loading) {
    return (
      <div className="my-4 rounded-xl border border-border/50 bg-card/40 p-6 flex items-center justify-center min-h-[260px]">
        <Loader2 className="w-5 h-5 animate-spin text-primary mr-2" />
        <span className="text-sm text-muted-foreground">Loading chart for {symbol}…</span>
      </div>
    );
  }

  if (error || !data || data.points.length === 0) {
    return (
      <div className="my-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-destructive mt-0.5 shrink-0" />
        <div className="text-sm">
          <div className="font-semibold text-destructive">Couldn't load chart for {symbol}</div>
          <div className="text-muted-foreground mt-0.5">{error || "No data available."}</div>
        </div>
      </div>
    );
  }

  const currencyDef = CURRENCIES.find((c) => c.code === currency) ?? CURRENCIES[0];
  const sym = currencyDef.symbol;
  const decimals = fxRate >= 50 ? 0 : 2;
  const fmt = (v: number) => `${sym}${v.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;

  const sliced = data.points.slice(-RANGE_DAYS[range]);
  const first = (sliced[0]?.close ?? 0) * fxRate;
  const last = (sliced[sliced.length - 1]?.close ?? 0) * fxRate;
  const change = last - first;
  const pct = first ? (change / first) * 100 : 0;
  const isUp = change >= 0;
  const lineColor = isUp ? "hsl(142, 76%, 45%)" : "hsl(0, 75%, 60%)";
  const baseColor = compareMode ? "hsl(var(--primary))" : lineColor;
  const gradId = `grad-${symbol}-${range}`;

  // Earnings badge urgency
  const earningsBadge = earnings ? (() => {
    const d = earnings.daysAway;
    if (d <= 1) return { label: d === 0 ? "Earnings today" : "Earnings tomorrow", tone: "urgent" };
    if (d <= 7) return { label: `Earnings in ${d} days`, tone: "warn" };
    if (d <= 30) return { label: `Earnings in ${d} days`, tone: "info" };
    return { label: `Next earnings: ${earnings.reportDate}`, tone: "info" };
  })() : null;

  const togglePeerCompare = (peer: string) => {
    setComparePeers((prev) =>
      prev.includes(peer) ? prev.filter((p) => p !== peer) : [...prev, peer].slice(0, 3),
    );
  };

  return (
    <div className="my-4 rounded-xl border border-border/50 bg-card/60 p-4 shadow-sm">
      {/* Header */}
      <div className="flex items-start justify-between mb-3 gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono font-bold text-lg text-foreground">{data.symbol}</span>
            {overview?.name && (
              <span className="text-xs text-muted-foreground truncate max-w-[200px]">
                {overview.name}
              </span>
            )}
            <button
              type="button"
              onClick={() => toggle(symbol)}
              className={
                "inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border transition-colors " +
                (isWatched
                  ? "bg-primary/15 text-primary border-primary/30 hover:bg-primary/25"
                  : "bg-secondary/40 text-muted-foreground border-border/40 hover:text-primary hover:border-primary/30")
              }
              title={isWatched ? "Remove from watchlist" : "Pin to watchlist"}
            >
              <Star className={"w-3 h-3 " + (isWatched ? "fill-primary" : "")} />
              {isWatched ? "Watching" : "Watch"}
            </button>
            {earningsBadge && (
              <span
                className={
                  "inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border " +
                  (earningsBadge.tone === "urgent"
                    ? "bg-destructive/15 text-destructive border-destructive/30"
                    : earningsBadge.tone === "warn"
                      ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                      : "bg-secondary/40 text-muted-foreground border-border/40")
                }
              >
                <Calendar className="w-3 h-3" /> {earningsBadge.label}
              </span>
            )}
          </div>
          <div className="flex items-baseline gap-3 mt-1 flex-wrap">
            <span className="text-2xl font-bold tabular-nums text-foreground">
              {fxLoading ? "…" : fmt(last)}
            </span>
            <span
              className={
                "flex items-center gap-1 text-sm font-semibold tabular-nums " +
                (isUp ? "text-success" : "text-destructive")
              }
            >
              {isUp ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
              {isUp ? "+" : ""}
              {fmt(change).replace(sym, "")}
              {sym} ({isUp ? "+" : ""}
              {pct.toFixed(2)}%)
            </span>
            <span className="text-xs text-muted-foreground">
              over {range} · {currencyDef.code}
            </span>
          </div>
          {fxError && (
            <div className="text-[11px] text-destructive mt-1">
              FX rate unavailable — showing USD. ({fxError})
            </div>
          )}
        </div>

        <div className="flex flex-col items-end gap-2">
          <div className="relative">
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              aria-label="Display currency"
              disabled={compareMode}
              className="appearance-none bg-secondary/40 hover:bg-secondary/60 transition-colors text-xs font-medium text-foreground rounded-md pl-2.5 pr-7 py-1.5 border border-border/40 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.symbol} {c.code} · {c.label}
                </option>
              ))}
            </select>
            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">▾</span>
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
      </div>

      {/* Toolbar: indicators + compare */}
      <div className="flex items-center gap-2 flex-wrap mb-3 text-[11px]">
        <div className="flex items-center gap-1.5 text-muted-foreground/70 mr-1">
          <Sigma className="w-3 h-3" />
          <span className="font-semibold uppercase tracking-wider">Indicators</span>
        </div>
        <ToggleChip active={showMA50} onClick={() => setShowMA50((v) => !v)} color="hsl(38, 92%, 60%)">
          SMA 50
        </ToggleChip>
        <ToggleChip active={showMA200} onClick={() => setShowMA200((v) => !v)} color="hsl(280, 70%, 65%)">
          SMA 200
        </ToggleChip>
        <ToggleChip active={showVolume} onClick={() => setShowVolume((v) => !v)} color="hsl(var(--muted-foreground))">
          Volume
        </ToggleChip>

        <div className="w-px h-4 bg-border/50 mx-1" />

        <ToggleChip
          active={compareMode}
          onClick={() => setCompareMode((v) => !v)}
          color="hsl(var(--primary))"
        >
          Compare
        </ToggleChip>

        {compareMode && peers.length > 0 && (
          <div className="flex items-center gap-1 flex-wrap">
            <span className="text-muted-foreground/60 ml-1">vs.</span>
            {peers.map((peer) => {
              const active = comparePeers.includes(peer);
              return (
                <button
                  key={peer}
                  type="button"
                  onClick={() => togglePeerCompare(peer)}
                  className={
                    "inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-mono font-medium transition-colors " +
                    (active
                      ? "bg-primary/15 text-primary border-primary/30"
                      : "bg-secondary/30 text-muted-foreground border-border/40 hover:border-primary/30 hover:text-foreground")
                  }
                >
                  {active ? <XIcon className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                  {peer}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Main chart */}
      <div className={"w-full " + (showVolume ? "h-[260px]" : "h-[220px]")}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartRows} margin={{ top: 5, right: 8, left: -8, bottom: 0 }}>
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={baseColor} stopOpacity={0.35} />
                <stop offset="100%" stopColor={baseColor} stopOpacity={0} />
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
            {/* Price axis (left) */}
            <YAxis
              yAxisId="price"
              domain={["auto", "auto"]}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) =>
                compareMode
                  ? `${v >= 0 ? "+" : ""}${v.toFixed(0)}%`
                  : `${sym}${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
              }
              width={64}
            />
            {/* Volume axis (right, hidden labels) */}
            {showVolume && !compareMode && (
              <YAxis
                yAxisId="volume"
                orientation="right"
                domain={[0, "dataMax"]}
                hide
              />
            )}
            <Tooltip
              contentStyle={{
                background: "hsl(var(--card))",
                border: "1px solid hsl(var(--border))",
                borderRadius: 8,
                fontSize: 12,
              }}
              labelStyle={{ color: "hsl(var(--muted-foreground))" }}
              formatter={(value: number, name: string) => {
                if (value == null) return ["—", name];
                if (name === "Volume") return [formatVolume(value), name];
                if (compareMode) return [`${value >= 0 ? "+" : ""}${value.toFixed(2)}%`, name];
                return [fmt(value), name];
              }}
            />
            {compareMode && <Legend wrapperStyle={{ fontSize: 11 }} iconType="line" />}

            {/* Volume bars (only for non-compare view) */}
            {showVolume && !compareMode && (
              <Bar
                yAxisId="volume"
                dataKey="volume"
                name="Volume"
                fill="hsl(var(--muted-foreground))"
                opacity={0.18}
                isAnimationActive={false}
                maxBarSize={6}
              />
            )}

            {/* Base price area */}
            {compareMode ? (
              <Line
                yAxisId="price"
                type="monotone"
                dataKey="basePct"
                name={data.symbol}
                stroke={baseColor}
                strokeWidth={2.2}
                dot={false}
                isAnimationActive={false}
              />
            ) : (
              <Area
                yAxisId="price"
                type="monotone"
                dataKey="close"
                name="Close"
                stroke={baseColor}
                strokeWidth={2}
                fill={`url(#${gradId})`}
                isAnimationActive={false}
              />
            )}

            {/* SMA overlays */}
            {showMA50 && (
              <Line
                yAxisId="price"
                type="monotone"
                dataKey="ma50"
                name="SMA 50"
                stroke="hsl(38, 92%, 60%)"
                strokeWidth={1.5}
                dot={false}
                strokeDasharray="4 3"
                isAnimationActive={false}
                connectNulls
              />
            )}
            {showMA200 && (
              <Line
                yAxisId="price"
                type="monotone"
                dataKey="ma200"
                name="SMA 200"
                stroke="hsl(280, 70%, 65%)"
                strokeWidth={1.5}
                dot={false}
                strokeDasharray="6 3"
                isAnimationActive={false}
                connectNulls
              />
            )}

            {/* Peer compare overlays */}
            {compareMode &&
              comparePeers.map((peer, i) => (
                <Line
                  key={peer}
                  yAxisId="price"
                  type="monotone"
                  dataKey={`peer_${peer}`}
                  name={peer}
                  stroke={COMPARE_COLORS[(i + 1) % COMPARE_COLORS.length]}
                  strokeWidth={1.8}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
              ))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Footer: sector + peer ranking + earnings details */}
      {(overview?.sector || peers.length > 0 || earnings) && (
        <div className="mt-3 pt-3 border-t border-border/30 flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-muted-foreground">
          {overview?.sector && (
            <span>
              <span className="text-muted-foreground/60">Sector:</span>{" "}
              <span className="text-foreground/80 font-medium">{overview.sector}</span>
            </span>
          )}
          {overview?.industry && (
            <span>
              <span className="text-muted-foreground/60">Industry:</span>{" "}
              <span className="text-foreground/80 font-medium">{overview.industry}</span>
            </span>
          )}
          {formatMarketCap(overview?.marketCap) && (
            <span>
              <span className="text-muted-foreground/60">Market cap:</span>{" "}
              <span className="text-foreground/80 font-medium tabular-nums">
                {formatMarketCap(overview?.marketCap)}
              </span>
            </span>
          )}
          {overview?.peRatio && overview.peRatio !== "None" && (
            <span>
              <span className="text-muted-foreground/60">P/E:</span>{" "}
              <span className="text-foreground/80 font-medium tabular-nums">{overview.peRatio}</span>
            </span>
          )}
          {peers.length > 0 && !compareMode && (
            <span>
              <span className="text-muted-foreground/60">Peers:</span>{" "}
              <span className="font-mono text-foreground/80">{peers.join(", ")}</span>
            </span>
          )}
          {earnings && (
            <span>
              <span className="text-muted-foreground/60">Next earnings:</span>{" "}
              <span className="text-foreground/80 font-medium">
                {earnings.reportDate}
                {earnings.estimate ? ` · est ${earnings.estimate}` : ""}
              </span>
            </span>
          )}
        </div>
      )}
    </div>
  );
});
StockChart.displayName = "StockChart";

interface ToggleChipProps {
  active: boolean;
  onClick: () => void;
  color: string;
  children: React.ReactNode;
}
function ToggleChip({ active, onClick, color, children }: ToggleChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "inline-flex items-center gap-1.5 px-2 py-1 rounded-full border font-medium transition-colors " +
        (active
          ? "bg-primary/15 text-primary border-primary/30"
          : "bg-secondary/30 text-muted-foreground border-border/40 hover:text-foreground hover:border-primary/30")
      }
    >
      <span
        className="w-2 h-2 rounded-full"
        style={{ background: active ? color : "transparent", border: `1px solid ${color}` }}
      />
      {children}
    </button>
  );
}
