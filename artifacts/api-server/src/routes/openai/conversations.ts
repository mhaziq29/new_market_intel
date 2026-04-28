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

async function fetchMarketData(symbols: string[]): Promise<string> {
  if (!ALPHA_VANTAGE_KEY || symbols.length === 0) return "";

  const results: string[] = [];

  for (const symbol of symbols.slice(0, 3)) {
    try {
      const url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${symbol}&apikey=${ALPHA_VANTAGE_KEY}`;
      const resp = await fetch(url);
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

Always add a brief disclaimer that this is for informational purposes only.`;

router.get("/chart/:symbol", async (req, res) => {
  try {
    const symbol = String(req.params.symbol || "").toUpperCase().trim();
    if (!/^[A-Z]{1,5}$/.test(symbol)) {
      res.status(400).json({ error: "Invalid symbol" });
      return;
    }
    if (!ALPHA_VANTAGE_KEY) {
      res.status(503).json({ error: "Market data provider not configured" });
      return;
    }

    const url = `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${symbol}&outputsize=compact&apikey=${ALPHA_VANTAGE_KEY}`;
    const resp = await fetch(url);
    const data = (await resp.json()) as Record<string, any>;

    const series = data["Time Series (Daily)"];
    if (!series) {
      const note = data["Note"] || data["Information"] || data["Error Message"];
      res.status(502).json({ error: note || "No data returned for symbol" });
      return;
    }

    const points = Object.entries(series)
      .map(([date, v]: [string, any]) => ({
        date,
        open: parseFloat(v["1. open"]),
        high: parseFloat(v["2. high"]),
        low: parseFloat(v["3. low"]),
        close: parseFloat(v["4. close"]),
        volume: parseInt(v["5. volume"], 10),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({ symbol, points });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch chart data");
    res.status(500).json({ error: "Failed to fetch chart data" });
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

    // Fetch live market data for any tickers mentioned
    const tickers = extractTickers(body.content);
    const marketContext = await fetchMarketData(tickers);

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

    // Inject market data into the last user message if we have it
    if (marketContext) {
      const last = chatMessages[chatMessages.length - 1];
      if (last.role === "user") {
        last.content = last.content + marketContext;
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
