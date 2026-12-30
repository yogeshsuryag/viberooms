import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api } from "./api";
import { ThemeId, useTheme } from "./theme";

export interface CurrentUser {
  id: string;
  username: string;
  email: string;
  displayName: string;
  avatar: string;
  bio: string;
  joinedLabel: string;
  tagLabel: string;
  theme: ThemeId;
  matchSystem: boolean;
  warmGlow: boolean;
  reduceMotion: boolean;
  joinCamOff: boolean;
  showTerminalWhenCamOff: boolean;
  notifyRoomSoon: boolean;
  notifyFollowLive: boolean;
  showSetupOnTile: boolean;
  leaderboardOptIn: boolean;
  dailyGoalMinutes: number;
  apiToken: string;
  streakDays?: number;
}

export interface ActiveRoomBanner {
  slug: string;
  name: string;
  phase: string;
  remainingSec: number;
}

interface AuthContextValue {
  user: CurrentUser | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  signup: (payload: { username: string; email: string; password: string; displayName: string }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  activeRoom: ActiveRoomBanner | null;
  setActiveRoom: (r: ActiveRoomBanner | null) => void;
  liveCount: number;
  toast: string | null;
  showToast: (msg: string) => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  login: async () => {},
  signup: async () => {},
  logout: async () => {},
  refreshUser: async () => {},
  activeRoom: null,
  setActiveRoom: () => {},
  liveCount: 4,
  toast: null,
  showToast: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeRoom, setActiveRoom] = useState<ActiveRoomBanner | null>({
    slug: "slow-evenings",
    name: "Slow evenings",
    phase: "focus",
    remainingSec: 1122,
  });
  const [liveCount, setLiveCount] = useState(4);
  const [toast, setToast] = useState<string | null>(null);
  const { setTheme, setReduceMotion } = useTheme();

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const data = await api<{ user: CurrentUser | null }>("/api/auth/me");
      setUser(data.user);
      if (data.user) {
        setTheme(data.user.theme, false);
        setReduceMotion(data.user.reduceMotion);
        api<{ liveCount: number }>("/api/streams")
          .then((s) => setLiveCount(s.liveCount))
          .catch(() => {});
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [setTheme, setReduceMotion]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // "Warm desk-lamp glow" setting drives a soft glow behind the app.
  useEffect(() => {
    document.documentElement.dataset.warmGlow = user?.warmGlow ? "1" : "0";
  }, [user?.warmGlow]);

  // "Match system appearance": morning by day, night after sunset (and follow OS dark mode).
  useEffect(() => {
    if (!user?.matchSystem) return;
    const apply = () => {
      const h = new Date().getHours();
      const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
      const next = h >= 7 && h < 18 ? (prefersDark ? "sage" : "morning") : "night";
      setTheme(next as any, false);
    };
    apply();
    const iv = setInterval(apply, 5 * 60 * 1000);
    return () => clearInterval(iv);
  }, [user?.matchSystem, setTheme]);

  const login = async (identifier: string, password: string) => {
    const data = await api<{ user: CurrentUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    });
    setUser(data.user);
    setTheme(data.user.theme, false);
    setReduceMotion(data.user.reduceMotion);
  };

  const signup = async (payload: { username: string; email: string; password: string; displayName: string }) => {
    const data = await api<{ user: CurrentUser }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setUser(data.user);
    setTheme(data.user.theme, false);
  };

  const logout = async () => {
    await api("/api/auth/logout", { method: "POST" });
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, login, signup, logout, refreshUser, activeRoom, setActiveRoom, liveCount, toast, showToast }}
    >
      {children}
      {toast && <div className="toast">{toast}</div>}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
