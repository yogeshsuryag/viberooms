import React, { createContext, useContext, useEffect, useState } from "react";
import { api } from "./api";

export type ThemeId = "dark" | "night" | "morning" | "sunset" | "sage";

export const THEMES: Array<{ id: ThemeId; name: string; sub: string; swatch: string }> = [
  { id: "morning", name: "Morning", sub: "cream", swatch: "#f6efe3" },
  { id: "sunset", name: "Sunset", sub: "peach", swatch: "#d4794a" },
  { id: "sage", name: "Sage", sub: "green", swatch: "#dce3cd" },
  { id: "dark", name: "Dark", sub: "charcoal", swatch: "#282a31" },
  { id: "night", name: "Night", sub: "lamp-lit", swatch: "#36271d" },
];

interface ThemeContextValue {
  theme: ThemeId;
  setTheme: (t: ThemeId, persistServer?: boolean) => void;
  reduceMotion: boolean;
  setReduceMotion: (v: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  setTheme: () => {},
  reduceMotion: false,
  setReduceMotion: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(() => {
    const saved = localStorage.getItem("viberooms-theme") as ThemeId | null;
    return saved && ["dark", "night", "morning", "sunset", "sage"].includes(saved) ? saved : "dark";
  });
  const [reduceMotion, setReduceMotionState] = useState<boolean>(
    () => localStorage.getItem("viberooms-reduce-motion") === "1"
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("viberooms-theme", theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.reduceMotion = reduceMotion ? "1" : "0";
    localStorage.setItem("viberooms-reduce-motion", reduceMotion ? "1" : "0");
  }, [reduceMotion]);

  const setTheme = (t: ThemeId, persistServer = true) => {
    setThemeState(t);
    document.documentElement.dataset.theme = t;
    localStorage.setItem("viberooms-theme", t);
    if (persistServer) {
      api("/api/settings", { method: "PATCH", body: JSON.stringify({ theme: t }) }).catch(() => {});
    }
  };

  const setReduceMotion = (v: boolean) => {
    setReduceMotionState(v);
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, reduceMotion, setReduceMotion }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
