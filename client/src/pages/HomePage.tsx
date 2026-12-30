import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppShell } from "../components/Shell";
import { useAuth } from "../lib/auth";
import { api, formatMinutes } from "../lib/api";
import { Avatar, Icon, MonitorTile } from "../lib/icons";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "quiet", label: "Quiet" },
  { id: "pomodoro", label: "Pomodoro" },
  { id: "build_in_public", label: "Build in public" },
  { id: "late_night", label: "Late night" },
  { id: "one_on_one", label: "1:1" },
];

export function HomePage() {
  const { user, showToast } = useAuth();
  const navigate = useNavigate();

  const [filter, setFilter] = useState("all");
  const [roomsData, setRoomsData] = useState<{ rooms: any[]; totalFocusing: number; openCount: number }>({
    rooms: [],
    totalFocusing: 0,
    openCount: 0,
  });
  const [sessionsData, setSessionsData] = useState<any>(null);
  const [streamsData, setStreamsData] = useState<any>(null);
  const [partiesData, setPartiesData] = useState<any>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Create room form
  const [rName, setRName] = useState("");
  const [rDesc, setRDesc] = useState("");
  const [rCat, setRCat] = useState("pomodoro");
  const [rFocus, setRFocus] = useState(25);
  const [rBreak, setRBreak] = useState(5);
  const [rOneOnOne, setROneOnOne] = useState(false);

  const loadRooms = (cat: string) => {
    api(`/api/rooms?category=${cat}`).then(setRoomsData).catch(() => {});
  };

  useEffect(() => {
    loadRooms(filter);
  }, [filter]);

  useEffect(() => {
    api("/api/sessions").then(setSessionsData).catch(() => {});
    api("/api/streams").then(setStreamsData).catch(() => {});
    api("/api/parties").then(setPartiesData).catch(() => {});
  }, []);

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = user?.displayName.split(" ")[0] || "builder";
  const dateLabel = now.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" }).toLowerCase();
  const timeLabel = now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });

  const slowRoom = roomsData.rooms.find((r) => r.slug === "slow-evenings") || roomsData.rooms[0];
  const gridRooms = roomsData.rooms.filter((r) => r.slug !== "slow-evenings").slice(0, 6);
  const maxBar = Math.max(60, ...(sessionsData?.weekBars || []).map((b: any) => b.minutes));

  const onCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api<{ slug: string }>("/api/rooms", {
        method: "POST",
        body: JSON.stringify({
          name: rName,
          description: rDesc,
          category: rOneOnOne ? "one_on_one" : rCat,
          focusMinutes: Number(rFocus),
          breakMinutes: Number(rBreak),
          isOneOnOne: rOneOnOne,
        }),
      });
      setCreateOpen(false);
      showToast(`Created "${rName}"`);
      navigate(`/rooms/${res.slug}`);
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const toggleRemind = async (roomId: string) => {
    try {
      const res = await api<{ reminded: boolean }>("/api/reminders/toggle", {
        method: "POST",
        body: JSON.stringify({ targetType: "room", targetId: roomId }),
      });
      showToast(res.reminded ? "Reminder set" : "Reminder removed");
      loadRooms(filter);
    } catch {}
  };

  const firstParty = partiesData?.parties?.[0];

  return (
    <AppShell nav="home">
      <div className="main">
        <div className="top" style={{ height: "auto", padding: "24px 0 18px", alignItems: "flex-start" }}>
          <div className="hello">
            <h1>
              {greeting}, {firstName}
            </h1>
            <div className="sub">
              {dateLabel} · {timeLabel} · {roomsData.totalFocusing || 212} focusing across {roomsData.openCount || 8} rooms
            </div>
          </div>
          <div className="sp" />
          <button className="btn" type="button" onClick={() => navigate(firstParty ? `/party/${firstParty.slug}` : "/party/agents-talk")}>
            <Icon name="party" />
            Start watch party
          </button>
          <button className="btn primary" type="button" onClick={() => setCreateOpen(true)}>
            <Icon name="plus" />
            Create room
            <span className="k" style={{ background: "rgba(0,0,0,.15)", color: "inherit", marginLeft: 4 }}>
              N
            </span>
          </button>
        </div>

        <div className="hero">
          <div className="panel cont">
            <div className="prev">
              {(slowRoom?.previews || []).slice(0, 6).map((p: any, idx: number) => (
                <MonitorTile
                  key={idx}
                  name={p.displayName}
                  avatar={p.avatar}
                  isTerminal={p.isTerminal}
                  terminalHtml={p.terminalHtml}
                />
              ))}
            </div>
            <div className="tx">
              <div className="sech" style={{ marginBottom: 0 }}>
                <span className="sub" style={{ letterSpacing: "0.08em", textTransform: "uppercase" }}>
                  Continue where you left off
                </span>
              </div>
              <h3>{slowRoom?.name || "Slow evenings"}</h3>
              <div className="m">
                {slowRoom?.modeLabel || "quiet room · pomodoro 25/5"} · {slowRoom?.focusingCount || 38} focusing
              </div>
              <div className="st">
                <div className="stack">
                  <Avatar avatar="p05" size={24} />
                  <Avatar avatar="p03" size={24} />
                  <Avatar avatar="p13" size={24} />
                </div>
                <span style={{ fontSize: 12.5, color: "var(--on-surface-3)" }}>Priya, Jonas and others</span>
              </div>
            </div>
            <button
              className="btn primary"
              type="button"
              onClick={() => navigate(`/rooms/${slowRoom?.slug || "slow-evenings"}`)}
            >
              Rejoin room
            </button>
          </div>

          <div className="panel goal">
            <div className="sech" style={{ marginBottom: 0 }}>
              <span className="sub" style={{ textTransform: "uppercase", letterSpacing: "0.08em" }}>
                This week&apos;s focus
              </span>
            </div>
            <div className="row">
              <span className="big">{formatMinutes(sessionsData?.thisWeekMinutes ?? 0)}</span>
              <span className="of">last 7 days</span>
            </div>
            <div className="bars">
              {(sessionsData?.weekBars || []).map((b: any, i: number) => (
                <i
                  key={b.date}
                  className={b.minutes >= 60 ? "on" : ""}
                  style={{ height: `${Math.max(14, Math.round((b.minutes / maxBar) * 100))}%` }}
                  title={`${b.label}: ${b.minutes}m`}
                />
              ))}
            </div>
            <div className="days">
              {(sessionsData?.weekBars || []).map((b: any) => (
                <span key={b.date}>{b.short}</span>
              ))}
            </div>
            <div className="streak">
              <Icon name="flame" size={15} />
              <span>
                today {formatMinutes(sessionsData?.todayMinutes ?? 0)} · {sessionsData?.currentStreak ?? 12} day streak
              </span>
            </div>
          </div>
        </div>

        <div className="cols">
          <div>
            <div className="sech">
              <h2>Study rooms</h2>
              <span className="sub">{roomsData.openCount} open</span>
              <div className="sp" />
              <div className="pills">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={"pill" + (filter === f.id ? " on" : "")}
                    onClick={() => setFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rooms">
              {gridRooms.map((r) => (
                <div key={r.id} className="rc" onClick={() => navigate(`/rooms/${r.slug}`)}>
                  <div className="prev">
                    {(r.previews.length
                      ? r.previews
                      : [{ avatar: "p05", displayName: "Open desk", isTerminal: false }]
                    )
                      .slice(0, 6)
                      .map((p: any, idx: number) => (
                        <MonitorTile
                          key={idx}
                          name={p.displayName}
                          avatar={p.avatar}
                          isTerminal={p.isTerminal}
                          terminalHtml={p.terminalHtml}
                        />
                      ))}
                  </div>
                  <div className="info">
                    <div>
                      <b>{r.name}</b>
                      <div className="meta">
                        <span>{r.scheduledFor ? r.modeLabel : `${r.focusingCount} focusing · ${r.modeLabel}`}</span>
                      </div>
                    </div>
                    {r.scheduledFor ? (
                      <button
                        type="button"
                        className="btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleRemind(r.id);
                        }}
                      >
                        {r.reminded ? "Set" : "Remind"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={"btn" + (r.focusingCount >= 6 ? " primary" : "")}
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/rooms/${r.slug}`);
                        }}
                      >
                        Join
                      </button>
                    )}
                  </div>
                  <div className="tags">
                    {r.tags.map((t: string) => (
                      <span key={t} className="tag">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="livenow">
            <div className="panel">
              <div className="sech">
                <h2>Live now</h2>
                <span className="sub">{streamsData?.liveCount ?? 0} streaming</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {(streamsData?.live || []).slice(0, 3).map((s: any) => (
                  <div
                    key={s.id}
                    className="litem"
                    style={{ display: "flex", gap: 12, alignItems: "center", cursor: "pointer" }}
                    onClick={() => navigate(`/live/${s.id}`)}
                  >
                    <div style={{ width: 108, flex: "none", position: "relative" }}>
                      <MonitorTile name={s.host.displayName} avatar={s.host.avatar} />
                      <span className="lv" style={{ position: "absolute", top: 6, left: 6, fontSize: 10, padding: "2px 6px" }}>
                        Live
                      </span>
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <b style={{ display: "block", fontSize: 13.5, lineHeight: 1.3 }}>{s.title}</b>
                      <small style={{ display: "block", color: "var(--ink-3)", fontSize: 12, marginTop: 2 }}>
                        {s.host.displayName} · {s.host.setup?.agents?.[0]?.name || s.category}
                      </small>
                      <small style={{ display: "block", color: "var(--accent)", fontFamily: "Geist Mono, monospace", fontSize: 11, marginTop: 3 }}>
                        ▸ {s.viewerCount} watching
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {firstParty && (
              <div className="panel" style={{ marginTop: 18, display: "flex", alignItems: "center", gap: 12 }}>
                <Icon name="party" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ display: "block", fontSize: 13.5 }}>Watch party · {firstParty.title}</b>
                  <small style={{ color: "var(--ink-3)", fontFamily: "Geist Mono, monospace", fontSize: 11 }}>
                    {firstParty.watchingCount} watching · {firstParty.hostName}
                  </small>
                </div>
                <button className="btn" type="button" onClick={() => navigate(`/party/${firstParty.slug}`)}>
                  Join
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {createOpen && (
        <div className="modal-backdrop" onClick={() => setCreateOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>Create study room</h2>
            <p className="modal-sub">Start a quiet focus room or a 1:1 pairing room with a synced timer.</p>
            <form onSubmit={onCreateRoom}>
              <div className="field">
                <label>Room name</label>
                <input required placeholder="Late night TypeScript" value={rName} onChange={(e) => setRName(e.target.value)} />
              </div>
              <div className="field">
                <label>Description</label>
                <input placeholder="Quiet 25/5 sprint, camera optional" value={rDesc} onChange={(e) => setRDesc(e.target.value)} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="field">
                  <label>Category</label>
                  <select value={rCat} onChange={(e) => setRCat(e.target.value)} disabled={rOneOnOne}>
                    <option value="pomodoro">Pomodoro</option>
                    <option value="quiet">Quiet</option>
                    <option value="build_in_public">Build in public</option>
                    <option value="late_night">Late night</option>
                  </select>
                </div>
                <div className="field">
                  <label>Timer (focus / break min)</label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input type="number" min={5} max={120} value={rFocus} onChange={(e) => setRFocus(Number(e.target.value))} style={{ width: "50%" }} />
                    <input type="number" min={1} max={30} value={rBreak} onChange={(e) => setRBreak(Number(e.target.value))} style={{ width: "50%" }} />
                  </div>
                </div>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, marginTop: 4, cursor: "pointer" }}>
                <input type="checkbox" checked={rOneOnOne} onChange={(e) => setROneOnOne(e.target.checked)} />
                Make this a 1:1 pairing room (max 2 people)
              </label>
              <div className="modal-actions">
                <button type="button" className="btn" onClick={() => setCreateOpen(false)}>Cancel</button>
                <button type="submit" className="btn primary">Create &amp; join</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
