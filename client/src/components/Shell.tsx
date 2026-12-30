import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { THEMES, useTheme } from "../lib/theme";
import { Avatar, Icon } from "../lib/icons";
import { api, formatClock } from "../lib/api";

const NAV_BROWSE = [
  { id: "home", label: "Home", icon: "home", k: "G H", to: "/" },
  { id: "room", label: "Study rooms", icon: "room", k: "G R", to: "/rooms/slow-evenings" },
  { id: "live", label: "Livestreams", icon: "live", k: "G L", to: "/live" },
  { id: "party", label: "Watch parties", icon: "party", k: "G W", to: "/party/agents-talk" },
  { id: "sessions", label: "Sessions", icon: "sessions", k: "G S", to: "/sessions" },
  { id: "leaderboard", label: "Leaderboard", icon: "trophy", k: "G B", to: "/leaderboard" },
];

const NAV_YOU = [
  { id: "profile", label: "Profile & setup", icon: "profile", k: "G P", to: "/profile" },
  { id: "settings", label: "Settings", icon: "settings", k: "G ,", to: "/settings" },
];

export function AppShell({
  nav,
  children,
}: {
  nav: string;
  children: React.ReactNode;
}) {
  const { user, activeRoom, liveCount } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [results, setResults] = useState<any>(null);

  useEffect(() => {
    document.body.dataset.nav = nav;
  }, [nav]);

  // Global keyboard shortcuts (Cmd+K, G+H/R/L/W/S/B/P/,)
  useEffect(() => {
    let gPressedAt = 0;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
        return;
      }
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Escape") {
        setSearchOpen(false);
        return;
      }
      const now = Date.now();
      if (e.key.toLowerCase() === "g" && !e.metaKey && !e.ctrlKey) {
        gPressedAt = now;
        return;
      }
      if (now - gPressedAt < 700) {
        const k = e.key.toLowerCase();
        if (k === "h") navigate("/");
        else if (k === "r") navigate("/rooms/slow-evenings");
        else if (k === "l") navigate("/live");
        else if (k === "w") navigate("/party/agents-talk");
        else if (k === "s") navigate("/sessions");
        else if (k === "b") navigate("/leaderboard");
        else if (k === "p") navigate("/profile");
        else if (k === ",") navigate("/settings");
        gPressedAt = 0;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  useEffect(() => {
    if (!searchOpen) return;
    const t = setTimeout(() => {
      api(`/api/search?q=${encodeURIComponent(searchQ)}`)
        .then(setResults)
        .catch(() => {});
    }, 120);
    return () => clearTimeout(t);
  }, [searchOpen, searchQ]);

  const activeNav = nav === "watch" || nav === "golive" ? "live" : nav;

  return (
    <div className="app">
      <aside className="side">
        <Link to="/" className="ws" style={{ textDecoration: "none" }}>
          <span className="mk">v</span>
          <div className="tx">
            <b>Viberooms</b>
            <small>{user ? `${user.username}'s desk · v0.4` : "v0.4"}</small>
          </div>
          <span className="ud">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="m7 14 5-5 5 5" />
            </svg>
            <svg className="dn" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="m7 14 5-5 5 5" />
            </svg>
          </span>
        </Link>

        <button className="search" type="button" onClick={() => setSearchOpen(true)}>
          <Icon name="search" size={15} />
          <span>Search</span>
          <span className="k">⌘K</span>
        </button>

        <nav className="nav">
          <div className="sec">Browse</div>
          {NAV_BROWSE.map((item) => (
            <Link key={item.id} className={activeNav === item.id ? "on" : ""} to={item.to}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.id === "live" ? (
                <span className="dot">{liveCount}</span>
              ) : (
                <span className="k">{item.k}</span>
              )}
            </Link>
          ))}
          <div className="sec">You</div>
          {NAV_YOU.map((item) => (
            <Link key={item.id} className={activeNav === item.id ? "on" : ""} to={item.to}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
              <span className="k">{item.k}</span>
            </Link>
          ))}
        </nav>

        <div className="grow" />

        {/* Quick theme switcher in the shell */}
        <div className="qtheme" aria-label="Quick theme switcher">
          <span className="qtheme-lbl">Theme</span>
          <div className="qtheme-dots">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                title={`${t.name} (${t.sub})`}
                aria-label={`Switch to ${t.name} theme`}
                className={"qtheme-dot" + (theme === t.id ? " on" : "")}
                style={{ background: t.swatch }}
                onClick={() => setTheme(t.id)}
              />
            ))}
          </div>
        </div>

        {activeRoom && (
          <Link to={`/rooms/${activeRoom.slug}`} className="inroom" style={{ textDecoration: "none" }}>
            <div className="lbl">
              <i />
              in a room
            </div>
            <div className="lv">
              <b>{activeRoom.name}</b>
              <span className="eq">
                <i style={{ height: 5 }} />
                <i style={{ height: 10 }} />
                <i style={{ height: 7 }} />
                <i style={{ height: 12 }} />
                <i style={{ height: 6 }} />
              </span>
            </div>
            <span className="t">
              {activeRoom.phase} · {formatClock(activeRoom.remainingSec)} left
            </span>
          </Link>
        )}

        {user && (
          <Link to="/settings" className="me" style={{ textDecoration: "none" }}>
            <Avatar avatar={user.avatar} size={34} />
            <div>
              <b>{user.displayName}</b>
              <small>
                @{user.username} · {user.streakDays ?? 12} day streak
              </small>
            </div>
            <span className="go">
              <Icon name="settings" size={16} />
            </span>
          </Link>
        )}
      </aside>

      {children}

      {searchOpen && (
        <div className="modal-backdrop" onClick={() => setSearchOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="field" style={{ marginBottom: 12 }}>
              <input
                autoFocus
                placeholder="Search study rooms, streams, watch parties, builders…"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
              />
            </div>
            {results && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12, maxHeight: 340, overflowY: "auto" }}>
                {results.rooms?.length > 0 && (
                  <div>
                    <div className="qtheme-lbl" style={{ marginBottom: 6 }}>Study rooms</div>
                    {results.rooms.map((r: any) => (
                      <div
                        key={r.slug}
                        style={{ padding: "7px 8px", borderRadius: 8, cursor: "pointer", display: "flex", justifyContent: "space-between" }}
                        onClick={() => { setSearchOpen(false); navigate(`/rooms/${r.slug}`); }}
                      >
                        <span>{r.name}</span>
                        <span style={{ color: "var(--ink-3)", fontSize: 12 }}>{r.mode_label}</span>
                      </div>
                    ))}
                  </div>
                )}
                {results.streams?.length > 0 && (
                  <div>
                    <div className="qtheme-lbl" style={{ marginBottom: 6 }}>Livestreams</div>
                    {results.streams.map((s: any) => (
                      <div
                        key={s.id}
                        style={{ padding: "7px 8px", borderRadius: 8, cursor: "pointer", display: "flex", justifyContent: "space-between" }}
                        onClick={() => { setSearchOpen(false); navigate(`/live/${s.id}`); }}
                      >
                        <span>{s.title}</span>
                        <span style={{ color: "var(--ink-3)", fontSize: 12 }}>{s.display_name}</span>
                      </div>
                    ))}
                  </div>
                )}
                {results.parties?.length > 0 && (
                  <div>
                    <div className="qtheme-lbl" style={{ marginBottom: 6 }}>Watch parties</div>
                    {results.parties.map((p: any) => (
                      <div
                        key={p.slug}
                        style={{ padding: "7px 8px", borderRadius: 8, cursor: "pointer" }}
                        onClick={() => { setSearchOpen(false); navigate(`/party/${p.slug}`); }}
                      >
                        {p.title}
                      </div>
                    ))}
                  </div>
                )}
                {results.users?.length > 0 && (
                  <div>
                    <div className="qtheme-lbl" style={{ marginBottom: 6 }}>Builders</div>
                    {results.users.map((u: any) => (
                      <div
                        key={u.username}
                        style={{ padding: "7px 8px", borderRadius: 8, cursor: "pointer", display: "flex", alignItems: "center", gap: 8 }}
                        onClick={() => { setSearchOpen(false); navigate(`/profile/${u.username}`); }}
                      >
                        <Avatar avatar={u.avatar} size={22} />
                        <span>{u.display_name}</span>
                        <span style={{ color: "var(--ink-3)", fontSize: 12 }}>@{u.username}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
