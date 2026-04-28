export type ThemeId =
  | "dark-finance"
  | "midnight"
  | "forest"
  | "cyberpunk"
  | "sunset"
  | "light"
  | "solarized";

export interface ThemeOption {
  id: ThemeId;
  name: string;
  description: string;
  preview: {
    bg: string;
    primary: string;
    accent: string;
  };
}

export const THEMES: ThemeOption[] = [
  {
    id: "dark-finance",
    name: "Dark Finance",
    description: "Sleek dark with tech blue",
    preview: { bg: "#0a0a0f", primary: "#3b82f6", accent: "#10b981" },
  },
  {
    id: "midnight",
    name: "Midnight Blue",
    description: "Deep ocean blues",
    preview: { bg: "#0a0f1c", primary: "#38bdf8", accent: "#22d3ee" },
  },
  {
    id: "forest",
    name: "Forest",
    description: "Calming dark greens",
    preview: { bg: "#0c1612", primary: "#22c55e", accent: "#a3e635" },
  },
  {
    id: "cyberpunk",
    name: "Cyberpunk",
    description: "Neon pink and cyan",
    preview: { bg: "#10061a", primary: "#ec4899", accent: "#06ffff" },
  },
  {
    id: "sunset",
    name: "Sunset",
    description: "Warm amber tones",
    preview: { bg: "#160e09", primary: "#f97316", accent: "#fbbf24" },
  },
  {
    id: "light",
    name: "Light",
    description: "Clean and bright",
    preview: { bg: "#ffffff", primary: "#2563eb", accent: "#16a34a" },
  },
  {
    id: "solarized",
    name: "Solarized",
    description: "Warm muted teal",
    preview: { bg: "#073642", primary: "#facc15", accent: "#2aa198" },
  },
];

export const DEFAULT_THEME: ThemeId = "dark-finance";
export const THEME_STORAGE_KEY = "marketintel.theme";
