import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppShell } from "../components/Shell";
import { api, formatMinutes } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Icon } from "../lib/icons";

export function SessionsPage() {
  const { showToast } = useAuth();
  const navigate = useNavigate();
  const [range, setRange] = useState<"week" | "month" | "year">("month");
  const [data, setData] = useState<any>(null);
  const [schedOpen, setSchedOpen] = useState(false);
  const [sTitle, setSTitle] = useState("");
  const [sTime, setSTime] = useState("21:00");
  const [sSub, setSSub] = useState("solo focus block");

  const load = () => {
    api(`/api/sessions?range=${range}`).then(setData).catch(() => {});
  };

  useEffect(() => {
    load();
  }, [range]);

  const onSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/api/sessions/schedule", {
      method: "POST",
      body: JSON.stringify({ title: sTitle, scheduledTime: sTime, subtitle: sSub }),
    });
    setSchedOpen(false);
    setSTitle("");
    showToast("Session scheduled");
    load();
  };

  const maxBar = Math.max(60, ...(data?.weekBars || []).map((b: any) => b.minutes));
  const deltaSign = (data?.weekDeltaMinutes ?? 0) >= 0 ? "+" : "-";

  return (
    <AppShell nav="sessions">
      <div className="main">
        <div className="top">
          <h1>Sessions &amp; stats</h1>
          <span className="sub">your focus history</span>
          <div className="sp" />
          <div className="pills">
            {(["week", "month", "year"] as const).map((r) => (
              <button key={r} type="button" className={"pill" + (range === r ? " on" : "")} onClick={() => setRange(r)}>
                {r[0].toUpperCase() + r.slice(1)}
              </button>
            ))}
          </div>
          <button type="button" className="btn" onClick={() => setSchedOpen(true)}>
            <Icon name="cal" size={15} /> Schedule session
          </button>
        </div>

        <div className="kpis" style={{ borderTop: "1px solid var(--hair)", borderBottom: "1px solid var(--hair)" }}>
          <div className="panel kpi">
            <span className="qtheme-lbl">THIS WEEK</span>
            <b>{formatMinutes(data?.thisWeekMinutes ?? 0)}</b>
            <small>
              <em>
                {deltaSign}
                {formatMinutes(Math.abs(data?.weekDeltaMinutes ?? 0))}
              </em>{" "}
              vs last week
            </small>
          </div>
          <div className="panel kpi" style={{ borderLeft: "1px solid var(--hair)" }}>
            <span className="qtheme-lbl">CURRENT STREAK</span>
            <b>{data?.currentStreak ?? 0} days</b>
            <small>best {data?.bestStreak ?? 0} days</small>
          </div>
          <div className="panel kpi" style={{ borderLeft: "1px solid var(--hair)" }}>
            <span className="qtheme-lbl">SESSIONS</span>
            <b>{data?.totalSessions ?? 0}</b>
            <small>avg {data?.avgMinutes ?? 0} min each</small>
          </div>
          <div className="panel kpi" style={{ borderLeft: "1px solid var(--hair)" }}>
            <span className="qtheme-lbl">FAVOURITE ROOM</span>
            <b>{data?.favouriteRoom?.name || "Slow evenings"}</b>
            <small>{data?.favouriteRoom?.count ?? 0} sessions</small>
          </div>
        </div>

        <div className="cols">
          <div>
            <div className="panel heat">
              <div className="hd">
                <span className="qtheme-lbl">FOCUS HEATMAP</span>
                <span className="c">last 18 weeks</span>
                <div className="sp" />
                <span className="c" style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  less
                  {[0, 1, 2, 3, 4].map((lv) => (
                    <i
                      key={lv}
                      style={{
                        display: "inline-block",
                        width: 10,
                        height: 10,
                        borderRadius: 2,
                        background:
                          lv === 0
                            ? "var(--surface-2)"
                            : `color-mix(in srgb, var(--accent) ${lv * 25}%, var(--surface-2))`,
                      }}
                    />
                  ))}
                  more
                </span>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateRows: "repeat(7, 20px)",
                  gridAutoFlow: "column",
                  gap: 5,
                  overflowX: "auto",
                }}
              >
                {(data?.heatmap || []).map((c: any) => (
                  <div
                    key={c.date}
                    title={`${c.date}: ${c.minutes}m`}
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 4,
                      background:
                        c.level === 0
                          ? "var(--surface-2)"
                          : `color-mix(in srgb, var(--accent) ${c.level * 24}%, var(--surface-2))`,
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="panel hist" style={{ borderTop: "1px solid var(--hair)", paddingTop: 16 }}>
              <div className="hd">
                <span className="qtheme-lbl">RECENT SESSIONS</span>
                <div className="sp" />
                <a href="/api/sessions/export" className="c" style={{ textDecoration: "none" }}>
                  export CSV ⌘E
                </a>
              </div>
              {(data?.recentSessions || []).map((s: any) => (
                <div
                  key={s.id}
                  className="sr"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "110px minmax(0,1fr) 150px 70px 80px",
                    alignItems: "center",
                    borderBottom: "1px solid var(--hair)",
                    fontSize: 13.5,
                  }}
                >
                  <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 11.5, color: "var(--ink-3)" }}>
                    {new Date(s.endedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }).toLowerCase()}
                  </span>
                  <b>{s.taskTitle}</b>
                  <span style={{ color: "var(--ink-3)", fontSize: 12.5 }}>{s.roomName}</span>
                  <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 12.5, textAlign: "right" }}>
                    {formatMinutes(s.durationMinutes)}
                  </span>
                  <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 11.5, color: "var(--ink-3)", textAlign: "right" }}>
                    {s.rounds} rounds
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div className="panel sched">
              <div className="hd">
                <span className="qtheme-lbl">UPCOMING</span>
              </div>
              {(data?.upcoming || []).map((u: any) => (
                <div
                  key={u.id}
                  style={{
                    display: "flex",
                    gap: 14,
                    padding: "10px 0",
                    borderBottom: "1px solid var(--hair)",
                    cursor: u.roomSlug ? "pointer" : "default",
                  }}
                  onClick={() => u.roomSlug && navigate(`/rooms/${u.roomSlug}`)}
                >
                  <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 12, color: "var(--accent)", width: 44 }}>
                    {u.scheduledTime}
                  </span>
                  <div>
                    <b style={{ display: "block", fontSize: 13.5 }}>{u.title}</b>
                    <small style={{ color: "var(--ink-3)", fontSize: 12 }}>{u.subtitle}</small>
                  </div>
                </div>
              ))}
            </div>

            <div className="panel wk" style={{ borderTop: "1px solid var(--hair)", paddingTop: 16 }}>
              <div className="hd">
                <span className="qtheme-lbl">THIS WEEK</span>
                <div className="sp" />
                <span className="c">hours</span>
              </div>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: 120, paddingTop: 12 }}>
                {(data?.weekBars || []).map((b: any) => (
                  <div key={b.date} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, height: "100%", justifyContent: "flex-end" }}>
                    <div
                      title={`${b.minutes}m`}
                      style={{
                        width: "100%",
                        height: `${Math.max(10, Math.round((b.minutes / maxBar) * 100))}%`,
                        borderRadius: "5px 5px 2px 2px",
                        background: b.minutes >= 90 ? "var(--accent)" : "var(--surface-3)",
                      }}
                    />
                    <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 10.5, color: "var(--ink-3)" }}>{b.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {schedOpen && (
        <div className="modal-backdrop" onClick={() => setSchedOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>Schedule a focus session</h2>
            <form onSubmit={onSchedule}>
              <div className="field">
                <label>Session title</label>
                <input required placeholder="Deep work · API refactor" value={sTitle} onChange={(e) => setSTitle(e.target.value)} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="field">
                  <label>Time</label>
                  <input required value={sTime} onChange={(e) => setSTime(e.target.value)} />
                </div>
                <div className="field">
                  <label>Note</label>
                  <input value={sSub} onChange={(e) => setSSub(e.target.value)} />
                </div>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn" onClick={() => setSchedOpen(false)}>Cancel</button>
                <button type="submit" className="btn primary">Schedule</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
