import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "../components/Shell";
import { api, formatMinutes, formatTokens } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Avatar, Icon } from "../lib/icons";

export function LeaderboardPage() {
  const { user, refreshUser, showToast } = useAuth();
  const [metric, setMetric] = useState<"tokens" | "time">("tokens");
  const [range, setRange] = useState<"week" | "month" | "all">("week");
  const [data, setData] = useState<any>(null);

  // Manual token log form
  const [logTokens, setLogTokens] = useState("");
  const [logAgent, setLogAgent] = useState("cursor");
  const [logProject, setLogProject] = useState("");
  const [apiModalOpen, setApiModalOpen] = useState(false);

  const load = useCallback(() => {
    api(`/api/leaderboard?metric=${metric}&range=${range}`)
      .then(setData)
      .catch(() => {});
  }, [metric, range]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleOptIn = async () => {
    const next = !data?.optedIn;
    await api("/api/settings", { method: "PATCH", body: JSON.stringify({ leaderboardOptIn: next }) });
    await refreshUser();
    load();
    showToast(next ? "You are now on the leaderboard" : "Hidden from the leaderboard");
  };

  const onManualLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(logTokens.replace(/[^0-9]/g, ""));
    if (!num || num <= 0) {
      showToast("Enter a positive token count");
      return;
    }
    try {
      await api("/api/tokens/report", {
        method: "POST",
        body: JSON.stringify({ tokens: num, agent: logAgent, project: logProject }),
      });
      setLogTokens("");
      setLogProject("");
      showToast(`Logged ${formatTokens(num)} tokens`);
      load();
    } catch (err: any) {
      showToast(err.message);
    }
  };

  return (
    <AppShell nav="leaderboard">
      <div className="main">
        <div className="top">
          <h1>Leaderboard</h1>
          <span className="sub">opt-in · {data?.totalSharing ?? 0} builders sharing</span>
          <div className="sp" />
          <button type="button" className="btn" onClick={() => setApiModalOpen(true)}>
            <Icon name="share" size={15} /> Report via API
          </button>
        </div>

        <div className="tools">
          <div className="seg">
            <span className={metric === "tokens" ? "on" : ""} onClick={() => setMetric("tokens")}>
              Tokens spent
            </span>
            <span className={metric === "time" ? "on" : ""} onClick={() => setMetric("time")}>
              Time spent
            </span>
          </div>
          <div className="sp" />
          <div className="optin">
            <Icon name="eye" size={14} />
            <span>only people who opted in appear here</span>
          </div>
          <div className="pills">
            {(
              [
                ["week", "This week"],
                ["month", "This month"],
                ["all", "All time"],
              ] as const
            ).map(([id, lbl]) => (
              <button key={id} type="button" className={"pill" + (range === id ? " on" : "")} onClick={() => setRange(id)}>
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Top 3 podium */}
        {data?.podium?.length > 0 && (
          <div className="pod">
            {data.podium.map((p: any, idx: number) => (
              <div key={p.userId} className={"panel pc" + (idx === 0 ? " first" : "")}>
                <span className="pos">{p.rank}</span>
                <Avatar avatar={p.avatar} size={42} />
                <div style={{ minWidth: 0 }}>
                  <b style={{ display: "block", fontSize: 15 }}>{p.displayName}</b>
                  <small style={{ color: "var(--ink-3)", fontFamily: "Geist Mono, monospace", fontSize: 11.5 }}>
                    {p.projectLabel || `@${p.username}`}
                  </small>
                </div>
                <div style={{ marginLeft: "auto", textAlign: "right" }}>
                  <div style={{ fontFamily: "Fraunces, serif", fontSize: 24, lineHeight: 1 }}>
                    {metric === "tokens" ? formatTokens(p.tokens) : formatMinutes(p.minutes)}
                  </div>
                  <small style={{ color: "var(--ink-3)", fontFamily: "Geist Mono, monospace", fontSize: 11 }}>
                    {metric === "tokens" ? `tokens · ${formatMinutes(p.minutes)}` : `time · ${formatTokens(p.tokens)}`}
                  </small>
                </div>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 310px", gap: 24, alignItems: "start" }}>
          <div className="panel tbl">
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "42px minmax(0,1fr) 90px 90px 72px",
                padding: "8px 10px",
                fontFamily: "Geist Mono, monospace",
                fontSize: 10.5,
                color: "var(--ink-3)",
                letterSpacing: "0.06em",
                borderBottom: "1px solid var(--hair)",
              }}
            >
              <span>#</span>
              <span>BUILDER</span>
              <span style={{ textAlign: "right", color: metric === "tokens" ? "var(--accent)" : undefined }}>TOKENS</span>
              <span style={{ textAlign: "right", color: metric === "time" ? "var(--accent)" : undefined }}>TIME</span>
              <span style={{ textAlign: "right" }}>STREAK</span>
            </div>
            {(data?.rows || []).map((r: any) => (
              <div
                key={r.userId}
                className={"lr" + (r.isMe ? " me" : "")}
                style={{
                  display: "grid",
                  gridTemplateColumns: "42px minmax(0,1fr) 90px 90px 72px",
                  alignItems: "center",
                  padding: "10px 10px",
                  borderBottom: "1px solid var(--hair)",
                }}
              >
                <span className="rk" style={{ fontFamily: "Geist Mono, monospace", fontSize: 13 }}>
                  {r.rank}
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                  <Avatar avatar={r.avatar} size={30} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <b style={{ fontSize: 13.5 }}>{r.displayName}</b>
                      {r.isMe && <span className="tag" style={{ color: "var(--accent)" }}>you</span>}
                    </div>
                    <small style={{ color: "var(--ink-3)", fontFamily: "Geist Mono, monospace", fontSize: 11 }}>
                      @{r.username} {r.projectLabel ? `· ${r.projectLabel}` : ""}
                    </small>
                  </div>
                </div>
                <span style={{ textAlign: "right", fontFamily: "Geist Mono, monospace", fontSize: 13, fontWeight: metric === "tokens" ? 600 : 400 }}>
                  {formatTokens(r.tokens)}
                </span>
                <span style={{ textAlign: "right", fontFamily: "Geist Mono, monospace", fontSize: 13, fontWeight: metric === "time" ? 600 : 400 }}>
                  {formatMinutes(r.minutes)}
                </span>
                <span style={{ textAlign: "right", fontFamily: "Geist Mono, monospace", fontSize: 12, color: "var(--ink-2)" }}>
                  {r.streakDays}d
                </span>
              </div>
            ))}
          </div>

          <aside className="side3" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div className="panel you">
              <div className="qtheme-lbl" style={{ marginBottom: 10 }}>
                YOUR POSITION · {range === "week" ? "THIS WEEK" : range === "month" ? "THIS MONTH" : "ALL TIME"}
              </div>
              {data?.me ? (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <Avatar avatar={user?.avatar} size={36} />
                    <div>
                      <b style={{ display: "block", fontSize: 14 }}>{user?.displayName}</b>
                      <small style={{ color: "var(--ink-3)", fontSize: 12 }}>
                        ranked by {metric === "tokens" ? "tokens spent" : "time spent"}
                      </small>
                    </div>
                  </div>
                  <div style={{ fontFamily: "Fraunces, serif", fontSize: 40, lineHeight: 1.1, marginTop: 12 }}>
                    #{data.me.rank}
                  </div>
                  <div className="kv" style={{ display: "grid", gridTemplateColumns: "1fr 1fr" }}>
                    <div>
                      <span className="qtheme-lbl">TOKENS</span>
                      <b style={{ display: "block", fontSize: 15 }}>{formatTokens(data.me.tokens)}</b>
                    </div>
                    <div>
                      <span className="qtheme-lbl">TIME</span>
                      <b style={{ display: "block", fontSize: 15 }}>{formatMinutes(data.me.minutes)}</b>
                    </div>
                    <div>
                      <span className="qtheme-lbl">BY {metric === "tokens" ? "TIME" : "TOKENS"}</span>
                      <b style={{ display: "block", fontSize: 15 }}>#{data.me.altRank ?? "—"}</b>
                    </div>
                    <div>
                      <span className="qtheme-lbl">STREAK</span>
                      <b style={{ display: "block", fontSize: 15 }}>{data.me.streakDays} days</b>
                    </div>
                  </div>
                  {data.me.above && (
                    <div style={{ marginTop: 14, fontFamily: "Geist Mono, monospace", fontSize: 11, color: "var(--ink-3)" }}>
                      {metric === "tokens"
                        ? `${formatTokens(data.me.above.tokensDiff)} tokens behind ${data.me.above.displayName} at #${data.me.above.rank}`
                        : `${formatMinutes(data.me.above.minutesDiff)} behind ${data.me.above.displayName} at #${data.me.above.rank}`}
                    </div>
                  )}
                </>
              ) : (
                <p style={{ fontSize: 13, color: "var(--ink-3)" }}>
                  You&apos;re currently opted out. Toggle visibility below to appear on the leaderboard.
                </p>
              )}
            </div>

            <div className="panel" style={{ borderTop: "1px solid var(--hair)", paddingTop: 16 }}>
              <div className="qtheme-lbl" style={{ marginBottom: 10 }}>LOG TOKEN USAGE</div>
              <form onSubmit={onManualLog} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <input
                  placeholder="Tokens (e.g. 500000)"
                  value={logTokens}
                  onChange={(e) => setLogTokens(e.target.value)}
                  style={{ background: "var(--surface-2)", border: "1px solid var(--hair2)", borderRadius: 9, padding: "8px 10px", fontSize: 13 }}
                />
                <div style={{ display: "flex", gap: 8 }}>
                  <select
                    value={logAgent}
                    onChange={(e) => setLogAgent(e.target.value)}
                    style={{ background: "var(--surface-2)", border: "1px solid var(--hair2)", borderRadius: 9, padding: "7px 8px", fontSize: 12.5, flex: 1 }}
                  >
                    <option value="cursor">Cursor</option>
                    <option value="claude-code">Claude Code</option>
                    <option value="codex">Codex</option>
                    <option value="v0">v0</option>
                  </select>
                  <button type="submit" className="btn primary" style={{ height: 34, padding: "0 12px" }}>
                    Log
                  </button>
                </div>
              </form>
            </div>

            <div className="panel" style={{ borderTop: "1px solid var(--hair)", paddingTop: 16 }}>
              <div className="qtheme-lbl" style={{ marginBottom: 8 }}>VISIBILITY</div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <div>
                  <b style={{ display: "block", fontSize: 13.5 }}>Show me on the leaderboard</b>
                  <small style={{ color: "var(--ink-3)", fontSize: 12 }}>
                    {data?.optedIn ? "You're opted in. Turn off to disappear from every range." : "Opted out. Turn on to rank."}
                  </small>
                </div>
                <button type="button" className={"sw" + (data?.optedIn ? " on" : "")} onClick={toggleOptIn} />
              </div>
            </div>
          </aside>
        </div>
      </div>

      {apiModalOpen && (
        <div className="modal-backdrop" onClick={() => setApiModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 540 }}>
            <h2>Report token usage via API</h2>
            <p className="modal-sub">Send token totals from your local agent scripts using your personal API token.</p>
            <pre
              style={{
                background: "var(--surface-2)",
                border: "1px solid var(--hair2)",
                borderRadius: 10,
                padding: 12,
                fontFamily: "Geist Mono, monospace",
                fontSize: 11.5,
                overflowX: "auto",
                lineHeight: 1.6,
              }}
            >
{`curl -X POST ${location.origin}/api/tokens/report \\
  -H "Authorization: Bearer ${user?.apiToken || "YOUR_TOKEN"}" \\
  -H "Content-Type: application/json" \\
  -d '{"tokens": 450000, "agent": "cursor", "project": "viberooms"}'`}
            </pre>
            <div className="modal-actions">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  navigator.clipboard?.writeText(user?.apiToken || "").catch(() => {});
                  showToast("API token copied");
                }}
              >
                Copy token
              </button>
              <button type="button" className="btn primary" onClick={() => setApiModalOpen(false)}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
