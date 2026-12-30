import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "./lib/theme";
import { AuthProvider, useAuth } from "./lib/auth";
import { AuthPage } from "./pages/AuthPage";
import { HomePage } from "./pages/HomePage";
import { RoomPage } from "./pages/RoomPage";
import { LivePage } from "./pages/LivePage";
import { WatchPage } from "./pages/WatchPage";
import { GoLivePage } from "./pages/GoLivePage";
import { PartyPage } from "./pages/PartyPage";
import { LeaderboardPage } from "./pages/LeaderboardPage";
import { SessionsPage } from "./pages/SessionsPage";
import { ProfilePage } from "./pages/ProfilePage";
import { SettingsPage } from "./pages/SettingsPage";

function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "var(--surf)", color: "var(--ink-3)", fontFamily: "Geist Mono, monospace", fontSize: 13 }}>
        loading Viberooms…
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<AuthPage mode="login" />} />
            <Route path="/signup" element={<AuthPage mode="signup" />} />
            <Route path="/" element={<Protected><HomePage /></Protected>} />
            <Route path="/rooms" element={<Protected><Navigate to="/rooms/slow-evenings" replace /></Protected>} />
            <Route path="/rooms/:slug" element={<Protected><RoomPage /></Protected>} />
            <Route path="/live" element={<Protected><LivePage /></Protected>} />
            <Route path="/live/go" element={<Protected><GoLivePage /></Protected>} />
            <Route path="/live/:id" element={<Protected><WatchPage /></Protected>} />
            <Route path="/party" element={<Protected><Navigate to="/party/agents-talk" replace /></Protected>} />
            <Route path="/party/:slug" element={<Protected><PartyPage /></Protected>} />
            <Route path="/leaderboard" element={<Protected><LeaderboardPage /></Protected>} />
            <Route path="/sessions" element={<Protected><SessionsPage /></Protected>} />
            <Route path="/profile" element={<Protected><ProfilePage /></Protected>} />
            <Route path="/profile/:username" element={<Protected><ProfilePage /></Protected>} />
            <Route path="/settings" element={<Protected><SettingsPage /></Protected>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
