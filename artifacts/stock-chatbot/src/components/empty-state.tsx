import { TrendingUp, Activity, BarChart, ShieldAlert } from "lucide-react";
import { WatchlistSection } from "@/components/watchlist-section";

interface EmptyStateProps {
  onActionSelect: (prompt: string) => void;
}

export function EmptyState({ onActionSelect }: EmptyStateProps) {
  const handleWatchlistSelect = (symbol: string) => {
    onActionSelect(`Give me an updated analysis of ${symbol}: recent price action, near-term catalysts, key support/resistance levels, and what to watch this week. [CHART:${symbol}]`);
  };

  const cards = [
    {
      title: "Stock Analysis",
      description: "Deep dive into financials, technicals, and catalysts for any ticker.",
      icon: TrendingUp,
      prompt: "Analyze the current outlook for NVDA including upcoming catalysts and technical levels.",
      color: "text-blue-400"
    },
    {
      title: "Market Pulse",
      description: "Get a bird's-eye view of today's market drivers and macro trends.",
      icon: Activity,
      prompt: "Give me a comprehensive market overview for today. What sectors are leading and lagging?",
      color: "text-green-400"
    },
    {
      title: "Portfolio Strategy",
      description: "Ask for portfolio allocation ideas based on risk tolerance.",
      icon: BarChart,
      prompt: "I have a moderate risk tolerance. What's a good sector rotation strategy for the current macro environment?",
      color: "text-purple-400"
    },
    {
      title: "Risk Assessment",
      description: "Evaluate downside risks for specific holdings or sectors.",
      icon: ShieldAlert,
      prompt: "What are the biggest macro risks to the tech sector going into the next quarter?",
      color: "text-orange-400"
    }
  ];

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 mt-12 animate-in fade-in duration-500">
      <div className="w-20 h-20 mb-8 relative">
        <div className="absolute inset-0 bg-primary/20 blur-2xl rounded-full" />
        <img 
          src={`${import.meta.env.BASE_URL}images/bot-avatar.png`} 
          alt="MarketIntel AI"
          className="w-full h-full object-cover rounded-2xl border border-white/10 shadow-2xl relative z-10"
        />
      </div>
      
      <h2 className="text-2xl md:text-3xl font-bold text-center mb-2 tracking-tight">
        Market intelligence, <span className="text-primary">unlocked.</span>
      </h2>
      <p className="text-muted-foreground text-center max-w-md mb-12 text-sm md:text-base leading-relaxed">
        I'm your AI financial analyst. Ask me to break down earnings reports, evaluate macro trends, or analyze specific stock tickers.
      </p>

      <WatchlistSection onSelect={handleWatchlistSelect} />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full max-w-3xl">
        {cards.map((card, i) => (
          <button
            key={i}
            onClick={() => onActionSelect(card.prompt)}
            className="flex flex-col text-left p-5 rounded-2xl glass-panel group hover:bg-secondary/40 transition-all duration-300 hover:scale-[1.02] active:scale-100"
          >
            <div className="flex items-center gap-3 mb-3">
              <div className={`p-2 rounded-lg bg-card border border-border/50 shadow-sm ${card.color}`}>
                <card.icon className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-foreground">{card.title}</h3>
            </div>
            <p className="text-sm text-muted-foreground/80 leading-relaxed">
              {card.description}
            </p>
            <div className="mt-4 text-xs font-mono text-primary/60 group-hover:text-primary transition-colors flex items-center">
              Try it →
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
