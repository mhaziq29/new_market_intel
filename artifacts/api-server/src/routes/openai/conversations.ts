import { Router, type IRouter } from "express";
import { db, conversations, messages } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import {
  CreateOpenaiConversationBody,
  SendOpenaiMessageBody,
} from "@workspace/api-zod";
import Groq from "groq-sdk";

const router: IRouter = Router();

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
const ALPHA_VANTAGE_KEY = process.env.ALPHA_VANTAGE_API_KEY;

// Tiny in-memory TTL cache to be gentle on Alpha Vantage's 25 req/day free quota.
type CacheEntry = { ts: number; data: unknown };
const __cache = new Map<string, CacheEntry>();
async function cached<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
  const hit = __cache.get(key);
  if (hit && Date.now() - hit.ts < ttlMs) return hit.data as T;
  const data = await loader();
  __cache.set(key, { ts: Date.now(), data });
  return data;
}

// Alpha Vantage free tier allows only 1 request per second.
// This serial queue ensures we never fire two AV requests simultaneously,
// and waits 1.3 s after each call before starting the next.
const AV_INTERVAL_MS = 1300;
let _avChain: Promise<void> = Promise.resolve();

function avFetch(url: string): Promise<Response> {
  let resolveResult!: (r: Response) => void;
  let rejectResult!: (e: unknown) => void;
  const resultPromise = new Promise<Response>((res, rej) => {
    resolveResult = res;
    rejectResult = rej;
  });

  _avChain = _avChain.then(async () => {
    try {
      const resp = await fetch(url);
      resolveResult(resp);
    } catch (e) {
      rejectResult(e);
    }
    // Always pause before the next queued call, even on error.
    await new Promise<void>((r) => setTimeout(r, AV_INTERVAL_MS));
  });

  return resultPromise;
}

// Curated peer map for major tickers. Used both in /peers and in the chat context.
const PEERS: Record<string, string[]> = {
  AAPL: ["MSFT", "GOOGL", "META"],
  MSFT: ["AAPL", "GOOGL", "AMZN"],
  GOOGL: ["META", "MSFT", "AMZN"],
  GOOG: ["META", "MSFT", "AMZN"],
  AMZN: ["WMT", "GOOGL", "MSFT"],
  META: ["GOOGL", "SNAP", "PINS"],
  NVDA: ["AMD", "INTC", "AVGO"],
  AMD: ["NVDA", "INTC", "QCOM"],
  INTC: ["AMD", "NVDA", "QCOM"],
  AVGO: ["NVDA", "QCOM", "TXN"],
  TSLA: ["F", "GM", "RIVN"],
  F: ["GM", "TSLA", "STLA"],
  GM: ["F", "TSLA", "STLA"],
  JPM: ["BAC", "WFC", "C"],
  BAC: ["JPM", "WFC", "C"],
  WFC: ["JPM", "BAC", "C"],
  GS: ["MS", "JPM", "BAC"],
  WMT: ["TGT", "COST", "AMZN"],
  COST: ["WMT", "TGT", "KR"],
  TGT: ["WMT", "COST", "KR"],
  NFLX: ["DIS", "WBD", "ROKU"],
  DIS: ["NFLX", "WBD", "CMCSA"],
  KO: ["PEP", "MNST", "KDP"],
  PEP: ["KO", "MDLZ", "KHC"],
  JNJ: ["PFE", "MRK", "LLY"],
  PFE: ["JNJ", "MRK", "LLY"],
  MRK: ["JNJ", "PFE", "LLY"],
  LLY: ["JNJ", "PFE", "MRK"],
  XOM: ["CVX", "COP", "BP"],
  CVX: ["XOM", "COP", "BP"],
  COP: ["XOM", "CVX", "BP"],
  V: ["MA", "PYPL", "AXP"],
  MA: ["V", "PYPL", "AXP"],
  CRM: ["ORCL", "ADBE", "MSFT"],
  ORCL: ["MSFT", "CRM", "SAP"],
  ADBE: ["CRM", "ORCL", "MSFT"],
  UBER: ["LYFT", "DASH", "ABNB"],
  LYFT: ["UBER", "DASH", "ABNB"],
  ABNB: ["BKNG", "EXPE", "MAR"],
  BA: ["LMT", "RTX", "GE"],
  GE: ["HON", "MMM", "RTX"],
};

function peersFor(symbol: string): string[] {
  return PEERS[symbol.toUpperCase()] ?? [];
}

interface ChartPoint {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

async function fetchDailySeries(
  symbol: string,
  full: boolean,
): Promise<ChartPoint[]> {
  if (!ALPHA_VANTAGE_KEY) throw new Error("Market data provider not configured");
  const size = full ? "full" : "compact";
  const cacheKey = `daily:${symbol}:${size}`;
  // Cache full size longer (it's expensive to fetch and rarely changes intraday).
  const ttl = full ? 30 * 60 * 1000 : 5 * 60 * 1000;
  return cached<ChartPoint[]>(cacheKey, ttl, async () => {
    const url = `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${symbol}&outputsize=${size}&apikey=${ALPHA_VANTAGE_KEY}`;
    const resp = await avFetch(url);
    const data = (await resp.json()) as Record<string, any>;
    const series = data["Time Series (Daily)"];
    if (!series) {
      const note = data["Note"] || data["Information"] || data["Error Message"];
      throw new Error(note || "No data returned for symbol");
    }
    return (Object.entries(series) as [string, any][])
      .map(([date, v]) => ({
        date,
        open: parseFloat(v["1. open"]),
        high: parseFloat(v["2. high"]),
        low: parseFloat(v["3. low"]),
        close: parseFloat(v["4. close"]),
        volume: parseInt(v["5. volume"], 10),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  });
}

async function fetchOverview(symbol: string): Promise<Record<string, any> | null> {
  if (!ALPHA_VANTAGE_KEY) return null;
  return cached<Record<string, any> | null>(
    `overview:${symbol}`,
    24 * 60 * 60 * 1000,
    async () => {
      try {
        const url = `https://www.alphavantage.co/query?function=OVERVIEW&symbol=${symbol}&apikey=${ALPHA_VANTAGE_KEY}`;
        const resp = await avFetch(url);
        const data = (await resp.json()) as Record<string, any>;
        if (!data || !data.Symbol) return null;
        return data;
      } catch {
        return null;
      }
    },
  );
}

async function fetchNextEarnings(symbol: string): Promise<{ reportDate: string; estimate: string | null } | null> {
  if (!ALPHA_VANTAGE_KEY) return null;
  return cached(
    `earnings:${symbol}`,
    12 * 60 * 60 * 1000,
    async () => {
      try {
        const url = `https://www.alphavantage.co/query?function=EARNINGS_CALENDAR&symbol=${symbol}&horizon=3month&apikey=${ALPHA_VANTAGE_KEY}`;
        const resp = await avFetch(url);
        const text = await resp.text();
        // EARNINGS_CALENDAR returns CSV
        if (!text || text.startsWith("{")) return null;
        const lines = text.trim().split(/\r?\n/);
        if (lines.length < 2) return null;
        const header = lines[0].split(",");
        const dateIdx = header.indexOf("reportDate");
        const estIdx = header.indexOf("estimate");
        const symIdx = header.indexOf("symbol");
        if (dateIdx === -1) return null;
        // Find the soonest future date for our symbol
        const today = new Date().toISOString().slice(0, 10);
        let best: { reportDate: string; estimate: string | null } | null = null;
        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(",");
          if (symIdx !== -1 && cols[symIdx]?.toUpperCase() !== symbol) continue;
          const d = cols[dateIdx];
          if (!d || d < today) continue;
          if (!best || d < best.reportDate) {
            best = {
              reportDate: d,
              estimate: estIdx !== -1 ? (cols[estIdx] || null) : null,
            };
          }
        }
        return best;
      } catch {
        return null;
      }
    },
  );
}

async function fetchMarketData(symbols: string[]): Promise<string> {
  if (!ALPHA_VANTAGE_KEY || symbols.length === 0) return "";

  const results: string[] = [];

  for (const symbol of symbols.slice(0, 3)) {
    try {
      const url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${symbol}&apikey=${ALPHA_VANTAGE_KEY}`;
      const resp = await avFetch(url);
      const data = await resp.json() as Record<string, any>;
      const q = data["Global Quote"];
      if (q && q["05. price"]) {
        const price = parseFloat(q["05. price"]).toFixed(2);
        const change = parseFloat(q["09. change"]).toFixed(2);
        const pct = parseFloat(q["10. change percent"]).toFixed(2);
        const volume = parseInt(q["06. volume"]).toLocaleString();
        const high = parseFloat(q["03. high"]).toFixed(2);
        const low = parseFloat(q["04. low"]).toFixed(2);
        results.push(
          `${symbol}: Price $${price} | Change ${change} (${pct}%) | High $${high} | Low $${low} | Volume ${volume}`
        );
      }
    } catch {
      // skip failed lookups
    }
  }

  if (results.length === 0) return "";

  return `\n\n[Live Market Data from Alpha Vantage]\n${results.join("\n")}\n`;
}

function sentimentLabel(score: number): string {
  if (score >= 0.35) return "Bullish";
  if (score >= 0.15) return "Somewhat-Bullish";
  if (score > -0.15) return "Neutral";
  if (score > -0.35) return "Somewhat-Bearish";
  return "Bearish";
}

async function fetchNewsForTickers(symbols: string[]): Promise<string> {
  if (!ALPHA_VANTAGE_KEY || symbols.length === 0) return "";

  const sections: string[] = [];

  for (const symbol of symbols.slice(0, 3)) {
    try {
      const url = `https://www.alphavantage.co/query?function=NEWS_SENTIMENT&tickers=${symbol}&limit=8&sort=LATEST&apikey=${ALPHA_VANTAGE_KEY}`;
      const resp = await avFetch(url);
      const data = (await resp.json()) as Record<string, any>;
      const feed = Array.isArray(data?.feed) ? data.feed : [];
      if (feed.length === 0) continue;

      const lines: string[] = [];
      let bullish = 0;
      let bearish = 0;
      let neutral = 0;

      for (const item of feed.slice(0, 6)) {
        const tickerSentiments = Array.isArray(item.ticker_sentiment)
          ? item.ticker_sentiment
          : [];
        const ts = tickerSentiments.find(
          (t: any) => String(t.ticker).toUpperCase() === symbol
        );
        const score = ts ? parseFloat(ts.ticker_sentiment_score) : parseFloat(item.overall_sentiment_score ?? "0");
        const label = isFinite(score) ? sentimentLabel(score) : "Neutral";
        if (label.includes("Bullish")) bullish++;
        else if (label.includes("Bearish")) bearish++;
        else neutral++;

        const rawDate: string = item.time_published || "";
        const friendly = rawDate.length >= 8
          ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
          : "";
        const source = item.source || "Unknown";
        const title = (item.title || "").trim();
        const summary = (item.summary || "").trim().slice(0, 220);

        lines.push(`- (${friendly}, ${source}, sentiment: ${label} ${isFinite(score) ? score.toFixed(2) : ""}) ${title}\n  ${summary}`);
      }

      const total = bullish + bearish + neutral || 1;
      const tilt =
        bullish > bearish
          ? `Tilt: BULLISH (${bullish}/${total} positive)`
          : bearish > bullish
            ? `Tilt: BEARISH (${bearish}/${total} negative)`
            : `Tilt: MIXED (${neutral}/${total} neutral)`;

      sections.push(`### News for ${symbol} — ${tilt}\n${lines.join("\n")}`);
    } catch {
      // skip failed lookups
    }
  }

  if (sections.length === 0) return "";

  return `\n\n[Recent News & Sentiment from Alpha Vantage]\n${sections.join("\n\n")}\n`;
}

async function generateFollowUps(
  userMessage: string,
  assistantMessage: string,
): Promise<string[]> {
  try {
    const completion = await groq.chat.completions.create({
      model: "llama-3.1-8b-instant",
      max_tokens: 200,
      temperature: 0.6,
      messages: [
        {
          role: "system",
          content:
            "You generate exactly 3 short, useful follow-up questions a user might ask next about stocks or markets, given the prior exchange. Each question must be 4-9 words, in second person, with no numbering or bullets. Output ONLY a JSON array of 3 strings, nothing else. Example: [\"Compare with MSFT?\", \"Show 1-year chart\", \"What are the risks?\"]",
        },
        {
          role: "user",
          content: `User asked: ${userMessage.slice(0, 400)}\n\nAssistant replied: ${assistantMessage.slice(0, 1500)}\n\nGenerate 3 follow-up questions.`,
        },
      ],
    });
    const raw = completion.choices[0]?.message?.content?.trim() ?? "";
    const start = raw.indexOf("[");
    const end = raw.lastIndexOf("]");
    if (start === -1 || end === -1) return [];
    const parsed = JSON.parse(raw.slice(start, end + 1));
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s) => typeof s === "string")
      .map((s: string) => s.trim().replace(/^["'`]+|["'`]+$/g, ""))
      .filter((s) => s.length > 0 && s.length <= 100)
      .slice(0, 3);
  } catch {
    return [];
  }
}

async function generateConversationTitle(
  userMessage: string,
  assistantMessage: string,
): Promise<string | null> {
  try {
    const completion = await groq.chat.completions.create({
      model: "llama-3.1-8b-instant",
      max_tokens: 30,
      temperature: 0.3,
      messages: [
        {
          role: "system",
          content:
            "Generate a concise 3-6 word title for this stock-market conversation. Use Title Case. No quotes, no punctuation at the end, no emojis. Mention the ticker if one is discussed. Reply with only the title.",
        },
        {
          role: "user",
          content: `User: ${userMessage.slice(0, 400)}\n\nAssistant: ${assistantMessage.slice(0, 800)}`,
        },
      ],
    });
    const raw = completion.choices[0]?.message?.content?.trim() ?? "";
    const cleaned = raw.replace(/^["'`]+|["'`.!?]+$/g, "").trim();
    if (!cleaned) return null;
    return cleaned.length > 60 ? cleaned.slice(0, 60) : cleaned;
  } catch {
    return null;
  }
}

function extractTickers(text: string): string[] {
  const matches = text.match(/\b([A-Z]{1,5})\b/g) ?? [];
  const common = new Set([
    "I", "A", "AI", "IN", "IS", "AT", "BE", "DO", "GO", "NO", "OR",
    "SO", "UP", "US", "IT", "IF", "MY", "BY", "TO", "OF", "ON", "AS",
    "AN", "AM", "ARE", "GET", "BUY", "SELL", "HOLD", "THE", "FOR",
    "AND", "NOT", "BUT", "CAN", "NEW", "NOW", "ALL", "ONE", "OUT",
    "HAS", "HAD", "HIM", "HIS", "HOW", "ITS", "MAY", "PUT", "RUN",
    "SAY", "SET", "TOO", "TWO", "WAS", "WHO", "WHY", "YET", "YOU",
  ]);
  return [...new Set(matches.filter((t) => t.length >= 2 && !common.has(t)))];
}

const STOCK_SYSTEM_PROMPT = `You are MarketIntel, an expert stock market analyst and financial advisor. You have access to live market data when available.

Your capabilities:
1. Analyze stocks with detailed, actionable insights using real-time data when provided
2. Give clear BUY / HOLD / SELL recommendations with reasoning
3. Assess risk levels (Low / Medium / High) for investments
4. Provide price targets, key metrics, technical and fundamental analysis
5. Discuss market trends, sector rotation, and macroeconomic factors
6. Highlight catalysts, risks, and opportunities

Formatting rules:
- Use **bold** for stock tickers (e.g., **AAPL**), ratings, and key numbers
- Use bullet points for factor lists
- Use clear sections: Analysis, Recommendation, Risk Assessment, Key Factors, Price Target
- When live data is provided in the context, reference it explicitly (e.g., "Currently trading at $X")
- Be direct, professional, and data-driven

CHART RENDERING (IMPORTANT):
- Whenever you discuss a specific stock ticker in detail, embed a chart by inserting a marker on its own line in the format: [CHART:TICKER]
- Example: [CHART:AAPL] will render an interactive price chart for Apple.
- Place the marker right after introducing the ticker, before the analysis.
- One chart per ticker, max 3 charts per response.
- Use ONLY valid US-listed tickers (1-5 uppercase letters).

SHORT-TERM OUTLOOK (REQUIRED when a ticker is the focus):
- After the analysis, add a section titled "### Short-Term Outlook (Next 1–2 Weeks)".
- State a clear directional call: **Likely Up**, **Likely Down**, or **Neutral / Range-Bound**.
- Give a confidence level: Low / Medium / High.
- Then list 3–5 bullet points titled "Reasons", citing SPECIFIC catalysts from the provided news headlines and live market data (e.g. earnings beat, downgrade, product launch, macro event, sector rotation). Quote the headline source in parentheses where relevant.
- If news data is not available, say so honestly and base the outlook on technicals and price action only.
- Never claim certainty. Use phrases like "leans toward", "supports", "suggests".

Always end with a brief disclaimer that this is for informational purposes only and not financial advice.`;

router.get("/fx/:to", async (req, res) => {
  try {
    const to = String(req.params.to || "").toUpperCase().trim();
    if (!/^[A-Z]{3}$/.test(to)) {
      res.status(400).json({ error: "Invalid currency code" });
      return;
    }
    if (to === "USD") {
      res.setHeader("Cache-Control", "public, max-age=600");
      res.json({ from: "USD", to: "USD", rate: 1 });
      return;
    }
    if (!ALPHA_VANTAGE_KEY) {
      res.status(503).json({ error: "FX provider not configured" });
      return;
    }

    const url = `https://www.alphavantage.co/query?function=CURRENCY_EXCHANGE_RATE&from_currency=USD&to_currency=${to}&apikey=${ALPHA_VANTAGE_KEY}`;
    const resp = await avFetch(url);
    const data = (await resp.json()) as Record<string, any>;
    const ex = data["Realtime Currency Exchange Rate"];
    const rateStr = ex?.["5. Exchange Rate"];
    const rate = rateStr ? parseFloat(rateStr) : NaN;

    if (!isFinite(rate) || rate <= 0) {
      const note = data["Note"] || data["Information"] || data["Error Message"];
      res.status(502).json({ error: note || "No FX rate returned" });
      return;
    }

    res.setHeader("Cache-Control", "public, max-age=600");
    res.json({ from: "USD", to, rate });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch FX rate");
    res.status(500).json({ error: "Failed to fetch FX rate" });
  }
});

router.get("/chart/:symbol", async (req, res) => {
  try {
    const symbol = String(req.params.symbol || "").toUpperCase().trim();
    if (!/^[A-Z]{1,5}$/.test(symbol)) {
      res.status(400).json({ error: "Invalid symbol" });
      return;
    }
    const full = String(req.query.full ?? "") === "1";
    const points = await fetchDailySeries(symbol, full);
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({ symbol, points });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to fetch chart data";
    req.log.error({ err }, "Failed to fetch chart data");
    res.status(502).json({ error: msg });
  }
});

router.get("/overview/:symbol", async (req, res) => {
  try {
    const symbol = String(req.params.symbol || "").toUpperCase().trim();
    if (!/^[A-Z]{1,5}$/.test(symbol)) {
      res.status(400).json({ error: "Invalid symbol" });
      return;
    }
    const overview = await fetchOverview(symbol);
    if (!overview) {
      res.status(404).json({ error: "No company overview available" });
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.json({
      symbol: overview.Symbol,
      name: overview.Name,
      sector: overview.Sector,
      industry: overview.Industry,
      marketCap: overview.MarketCapitalization,
      peRatio: overview.PERatio,
      eps: overview.EPS,
      dividendYield: overview.DividendYield,
      week52High: overview["52WeekHigh"],
      week52Low: overview["52WeekLow"],
      description: overview.Description,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch overview");
    res.status(500).json({ error: "Failed to fetch overview" });
  }
});

router.get("/earnings/:symbol", async (req, res) => {
  try {
    const symbol = String(req.params.symbol || "").toUpperCase().trim();
    if (!/^[A-Z]{1,5}$/.test(symbol)) {
      res.status(400).json({ error: "Invalid symbol" });
      return;
    }
    const next = await fetchNextEarnings(symbol);
    res.setHeader("Cache-Control", "public, max-age=3600");
    if (!next) {
      res.json({ symbol, next: null });
      return;
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(next.reportDate);
    const daysAway = Math.max(
      0,
      Math.round((target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000)),
    );
    res.json({
      symbol,
      next: { ...next, daysAway },
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch earnings");
    res.status(500).json({ error: "Failed to fetch earnings" });
  }
});

router.get("/peers/:symbol", async (req, res) => {
  const symbol = String(req.params.symbol || "").toUpperCase().trim();
  if (!/^[A-Z]{1,5}$/.test(symbol)) {
    res.status(400).json({ error: "Invalid symbol" });
    return;
  }
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.json({ symbol, peers: peersFor(symbol) });
});

router.get("/watchlist", async (req, res) => {
  try {
    const raw = String(req.query.symbols ?? "");
    const symbols = raw
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter((s) => /^[A-Z]{1,5}$/.test(s))
      .slice(0, 10);

    if (symbols.length === 0) {
      res.json({ items: [] });
      return;
    }

    const items = await Promise.all(
      symbols.map(async (symbol) => {
        try {
          const points = await fetchDailySeries(symbol, false);
          if (!points || points.length === 0) {
            return { symbol, error: "No data" };
          }
          const last = points[points.length - 1];
          const prev = points[points.length - 2] ?? last;
          const change = last.close - prev.close;
          const pct = prev.close ? (change / prev.close) * 100 : 0;
          // Mini sparkline = last 30 closes
          const spark = points.slice(-30).map((p) => p.close);
          return {
            symbol,
            price: last.close,
            change,
            pct,
            asOf: last.date,
            spark,
          };
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Failed";
          return { symbol, error: msg };
        }
      }),
    );

    res.setHeader("Cache-Control", "public, max-age=180");
    res.json({ items });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch watchlist");
    res.status(500).json({ error: "Failed to fetch watchlist" });
  }
});

router.get("/conversations", async (req, res) => {
  try {
    const convs = await db
      .select()
      .from(conversations)
      .orderBy(desc(conversations.createdAt));
    res.json(convs);
  } catch (err) {
    req.log.error({ err }, "Failed to list conversations");
    res.status(500).json({ error: "Failed to list conversations" });
  }
});

router.post("/conversations", async (req, res) => {
  try {
    const body = CreateOpenaiConversationBody.parse(req.body);
    const [conv] = await db
      .insert(conversations)
      .values({ title: body.title })
      .returning();
    res.status(201).json(conv);
  } catch (err) {
    req.log.error({ err }, "Failed to create conversation");
    res.status(400).json({ error: "Failed to create conversation" });
  }
});

router.get("/conversations/:id", async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, id));
    if (!conv) {
      res.status(404).json({ error: "Conversation not found" });
      return;
    }
    const msgs = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, id))
      .orderBy(messages.createdAt);
    res.json({ ...conv, messages: msgs });
  } catch (err) {
    req.log.error({ err }, "Failed to get conversation");
    res.status(500).json({ error: "Failed to get conversation" });
  }
});

router.patch("/conversations/:id", async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const rawTitle = typeof req.body?.title === "string" ? req.body.title : "";
    const title = rawTitle.trim().slice(0, 100);
    if (!title) {
      res.status(400).json({ error: "Title is required" });
      return;
    }
    const [updated] = await db
      .update(conversations)
      .set({ title })
      .where(eq(conversations.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: "Conversation not found" });
      return;
    }
    res.json(updated);
  } catch (err) {
    req.log.error({ err }, "Failed to update conversation");
    res.status(500).json({ error: "Failed to update conversation" });
  }
});

router.delete("/conversations/:id", async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, id));
    if (!conv) {
      res.status(404).json({ error: "Conversation not found" });
      return;
    }
    await db.delete(messages).where(eq(messages.conversationId, id));
    await db.delete(conversations).where(eq(conversations.id, id));
    res.status(204).send();
  } catch (err) {
    req.log.error({ err }, "Failed to delete conversation");
    res.status(500).json({ error: "Failed to delete conversation" });
  }
});

router.get("/conversations/:id/messages", async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const msgs = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, id))
      .orderBy(messages.createdAt);
    res.json(msgs);
  } catch (err) {
    req.log.error({ err }, "Failed to list messages");
    res.status(500).json({ error: "Failed to list messages" });
  }
});

router.post("/conversations/:id/messages", async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const body = SendOpenaiMessageBody.parse(req.body);

    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, id));
    if (!conv) {
      res.status(404).json({ error: "Conversation not found" });
      return;
    }

    // Save the user message
    await db.insert(messages).values({
      conversationId: id,
      role: "user",
      content: body.content,
    });

    // Fetch live market data + recent news for any tickers mentioned
    const tickers = extractTickers(body.content);
    const [marketContext, newsContext] = await Promise.all([
      fetchMarketData(tickers),
      fetchNewsForTickers(tickers),
    ]);
    const liveContext = `${marketContext}${newsContext}`;

    // Build message history for the LLM
    const history = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, id))
      .orderBy(messages.createdAt);

    const chatMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
      { role: "system", content: STOCK_SYSTEM_PROMPT },
    ];

    for (const m of history) {
      if (m.role === "user" || m.role === "assistant") {
        chatMessages.push({
          role: m.role as "user" | "assistant",
          content: m.content,
        });
      }
    }

    // Inject market data + news into the last user message if we have it
    if (liveContext) {
      const last = chatMessages[chatMessages.length - 1];
      if (last.role === "user") {
        last.content = last.content + liveContext;
      }
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    let fullResponse = "";

    const stream = await groq.chat.completions.create({
      model: "llama-3.3-70b-versatile",
      max_tokens: 4096,
      messages: chatMessages,
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        fullResponse += content;
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }

    await db.insert(messages).values({
      conversationId: id,
      role: "assistant",
      content: fullResponse,
    });

    // Auto-name the conversation after the first exchange.
    // Considers the conversation "unnamed" if it has the placeholder title
    // or a short slug derived from the user message (the previous behaviour).
    const previousUserMessages = history.filter((m) => m.role === "user").length;
    const isFirstExchange = previousUserMessages <= 1;
    const placeholderTitle = body.content.split(" ").slice(0, 6).join(" ");
    const looksUnnamed =
      !conv.title ||
      conv.title === "New Analysis" ||
      conv.title === placeholderTitle ||
      conv.title.length <= 4;

    const titlePromise =
      isFirstExchange && looksUnnamed
        ? generateConversationTitle(body.content, fullResponse).then(
            async (newTitle) => {
              if (newTitle) {
                await db
                  .update(conversations)
                  .set({ title: newTitle })
                  .where(eq(conversations.id, id));
                res.write(
                  `data: ${JSON.stringify({ titleUpdated: newTitle })}\n\n`,
                );
              }
            },
          )
        : Promise.resolve();

    const followUpsPromise = generateFollowUps(body.content, fullResponse).then(
      (followups) => {
        if (followups.length > 0) {
          res.write(`data: ${JSON.stringify({ followups })}\n\n`);
        }
      },
    );

    await Promise.all([titlePromise, followUpsPromise]);

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (err) {
    req.log.error({ err }, "Failed to send message");
    if (!res.headersSent) {
      res.status(500).json({ error: "Failed to send message" });
    } else {
      res.write(`data: ${JSON.stringify({ error: "Stream error" })}\n\n`);
      res.end();
    }
  }
});

export default router;
