import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppShell } from "../components/Shell";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { THEMES, ThemeId, useTheme } from "../lib/theme";
import { Icon } from "../lib/icons";

const THEME_PREVIEW_COLORS: Record<ThemeId, { bg: string; mon: string; accent: string }> = {
  morning: { bg: "#f6efe3", mon: "#e4d4be", accent: "#c7783e" },
  sunset: { bg: "#e8a06d", mon: "#7d4930", accent: "#452719" },
  sage: { bg: "#e9ecdf", mon: "#c2ccb2", accent: "#587051" },
  dark: { bg: "#26282e", mon: "#434750", accent: "#e8a35c" },
  night: { bg: "#221a15", mon: "#3c2e24", accent: "#e8a35c" },
};

export function SettingsPage() {
  const { user, refreshUser, logout, showToast } = useAuth();
  const { theme, setTheme, setReduceMotion } = useTheme();
  const navigate = useNavigate();
  const [section, setSection] = useState("Appearance");

  const patch = async (body: Record<string, unknown>, msg = "Settings saved") => {
    await api("/api/settings", { method: "PATCH", body: JSON.stringify(body) });
    if (typeof body.reduceMotion === "boolean") setReduceMotion(body.reduceMotion);
    await refreshUser();
    showToast(msg);
  };

  const regenToken = async () => {
    await api("/api/settings/regenerate-token", { method: "POST" });
    await refreshUser();
    showToast("API token regenerated");
  };

  const onLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <AppShell nav="settings">
      <div className="main">
        <div className="top">
          <h1>Settings</h1>
          <span className="sub">appearance, devices, privacy</span>
          <div className="sp" />
          <button type="button" className="btn primary" onClick={() => showToast("All changes are saved automatically")}>

            Save changes
          </button>
        </div>

        <div className="lay">
          <nav className="snav">
            {["Appearance", "Audio & video", "Notifications", "Privacy & sharing", "Keyboard shortcuts", "Account"].map((s) => (
              <a
                key={s}
                href={"#" + s.toLowerCase().replace(/[^a-z]/g, "")}
                className={section === s ? "on" : ""}
                onClick={(e) => {
                  e.preventDefault();
                  setSection(s);
                  const id = s.toLowerCase().replace(/[^a-z]/g, "");
                  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              >
                {s}
              </a>
            ))}
          </nav>

          <div>
            {/* Appearance & 5 Themes */}
            <div className="panel sec" id="appearance">
              <div className="hd">
                <h2>Theme</h2>
                <span>changes the whole app, including your tiles</span>
              </div>
              <div className="themes">
                {THEMES.map((t) => {
                  const p = THEME_PREVIEW_COLORS[t.id];
                  const active = theme === t.id;
                  return (
                    <div
                      key={t.id}
                      data-testid={`theme-card-${t.id}`}
                      className={"th" + (active ? " on" : "")}
                      onClick={() => {
                        setTheme(t.id, true);
                        showToast(`Theme switched to ${t.name}`);
                      }}
                    >
                      <div
                        className="pv"
                        style={{
                          background: p.bg,
                          borderRadius: 8,
                          padding: 8,
                          display: "flex",
                          gap: 6,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <div style={{ width: 34, height: 22, borderRadius: 4, background: p.mon, border: "2px solid rgba(0,0,0,.35)" }} />
                        <div style={{ width: 34, height: 22, borderRadius: 4, background: p.mon, border: "2px solid rgba(0,0,0,.35)" }} />
                      </div>
                      <div className="nm" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <span>
                          <b>{t.name}</b> <small style={{ color: "var(--ink-3)" }}>{t.sub}</small>
                        </span>
                        {active && (
                          <span style={{ color: "var(--accent)" }}>
                            <Icon name="check" size={14} />
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="opt" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px solid var(--hair)", marginTop: 14 }}>
                <div>
                  <b style={{ display: "block", fontSize: 13.5 }}>Match system appearance</b>
                  <small style={{ color: "var(--ink-3)", fontSize: 12 }}>morning by day, night after sunset</small>
                </div>
                <button
                  type="button"
                  className={"sw" + (user?.matchSystem ? " on" : "")}
                  onClick={() => patch({ matchSystem: !user?.matchSystem })}
                />
              </div>

              <div className="opt" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px solid var(--hair)" }}>
                <div>
                  <b style={{ display: "block", fontSize: 13.5 }}>Warm desk-lamp glow</b>
                  <small style={{ color: "var(--ink-3)", fontSize: 12 }}>soft light behind the room</small>
                </div>
                <button
                  type="button"
                  className={"sw" + (user?.warmGlow ? " on" : "")}
                  onClick={() => patch({ warmGlow: !user?.warmGlow })}
                />
              </div>

              <div className="opt" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px solid var(--hair)" }}>
                <div>
                  <b style={{ display: "block", fontSize: 13.5 }}>Reduce motion</b>
                  <small style={{ color: "var(--ink-3)", fontSize: 12 }}>no tile hover lift or timer animation</small>
                </div>
                <button
                  type="button"
                  className={"sw" + (user?.reduceMotion ? " on" : "")}
                  onClick={() => patch({ reduceMotion: !user?.reduceMotion })}
                />
              </div>
            </div>

            <div className="two" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
              <div className="panel sec" id="audiovideo">
                <div className="hd">
                  <h2>Audio &amp; video</h2>
                </div>
                <div className="opt" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px solid var(--hair)" }}>
                  <b style={{ fontSize: 13.5 }}>Join rooms with camera off</b>
                  <button
                    type="button"
                    className={"sw" + (user?.joinCamOff ? " on" : "")}
                    onClick={() => patch({ joinCamOff: !user?.joinCamOff })}
                  />
                </div>
                <div className="opt" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px solid var(--hair)" }}>
                  <b style={{ fontSize: 13.5 }}>Show terminal when camera is off</b>
                  <button
                    type="button"
                    className={"sw" + (user?.showTerminalWhenCamOff ? " on" : "")}
                    onClick={() => patch({ showTerminalWhenCamOff: !user?.showTerminalWhenCamOff })}
                  />
                </div>
              </div>

              <div className="panel sec" id="keyboardshortcuts" style={{ borderLeft: "1px solid var(--hair)", paddingLeft: 24 }}>
                <div className="hd">
                  <h2>Keyboard shortcuts</h2>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 20px" }}>
                  {[
                    ["Search", "⌘K"],
                    ["Mute", "M"],
                    ["Home", "G H"],
                    ["Study rooms", "G R"],
                    ["Livestreams", "G L"],
                    ["Watch parties", "G W"],
                    ["Leaderboard", "G B"],
                    ["Settings", "G ,"],
                  ].map(([lbl, k]) => (
                    <div key={lbl} className="kr" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px solid var(--hair)", fontSize: 13 }}>
                      <span>{lbl}</span>
                      <span className="k">{k}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="two" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
              <div className="panel sec" id="notifications">
                <div className="hd">
                  <h2>Notifications</h2>
                </div>
                <div className="opt" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px solid var(--hair)" }}>
                  <div>
                    <b style={{ display: "block", fontSize: 13.5 }}>Room starting soon</b>
                    <small style={{ color: "var(--ink-3)", fontSize: 12 }}>10 minutes before a scheduled session</small>
                  </div>
                  <button
                    type="button"
                    className={"sw" + (user?.notifyRoomSoon ? " on" : "")}
                    onClick={() => patch({ notifyRoomSoon: !user?.notifyRoomSoon })}
                  />
                </div>
                <div className="opt" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px solid var(--hair)" }}>
                  <div>
                    <b style={{ display: "block", fontSize: 13.5 }}>Someone you follow goes live</b>
                  </div>
                  <button
                    type="button"
                    className={"sw" + (user?.notifyFollowLive ? " on" : "")}
                    onClick={() => patch({ notifyFollowLive: !user?.notifyFollowLive })}
                  />
                </div>
              </div>

              <div className="panel sec" id="privacysharing" style={{ borderLeft: "1px solid var(--hair)", paddingLeft: 24 }}>
                <div className="hd">
                  <h2>Privacy &amp; sharing</h2>
                </div>
                <div className="opt" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px solid var(--hair)" }}>
                  <div>
                    <b style={{ display: "block", fontSize: 13.5 }}>Show my agent &amp; project on my tile</b>
                    <small style={{ color: "var(--ink-3)", fontSize: 12 }}>opt-in · rooms only</small>
                  </div>
                  <button
                    type="button"
                    className={"sw" + (user?.showSetupOnTile ? " on" : "")}
                    onClick={() => patch({ showSetupOnTile: !user?.showSetupOnTile })}
                  />
                </div>
                <div className="opt" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px solid var(--hair)" }}>
                  <div>
                    <b style={{ display: "block", fontSize: 13.5 }}>Appear on the leaderboard</b>
                    <small style={{ color: "var(--ink-3)", fontSize: 12 }}>opt-in · tokens and time</small>
                  </div>
                  <button
                    type="button"
                    className={"sw" + (user?.leaderboardOptIn ? " on" : "")}
                    onClick={() => patch({ leaderboardOptIn: !user?.leaderboardOptIn })}
                  />
                </div>
                <div className="opt" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, borderTop: "1px solid var(--hair)" }}>
                  <div style={{ minWidth: 0 }}>
                    <b style={{ display: "block", fontSize: 13 }}>Token reporting API key</b>
                    <small style={{ fontFamily: "Geist Mono, monospace", fontSize: 11, color: "var(--ink-3)" }}>
                      {user?.apiToken ? user.apiToken.slice(0, 22) + "…" : ""}
                    </small>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="btn"
                      style={{ height: 28, padding: "0 9px", fontSize: 11.5 }}
                      onClick={() => {
                        navigator.clipboard?.writeText(user?.apiToken || "").catch(() => {});
                        showToast("API token copied");
                      }}
                    >
                      Copy
                    </button>
                    <button type="button" className="btn" style={{ height: 28, padding: "0 9px", fontSize: 11.5 }} onClick={regenToken}>
                      Rotate
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="panel sec" id="account" style={{ borderTop: "1px solid var(--hair)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <b style={{ fontSize: 14 }}>Signed in as {user?.displayName} (@{user?.username})</b>
                <small style={{ display: "block", color: "var(--ink-3)", fontSize: 12 }}>{user?.email}</small>
              </div>
              <button type="button" className="btn" onClick={onLogout}>
                <Icon name="leave" size={15} /> Log out
              </button>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
