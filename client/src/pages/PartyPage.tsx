import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AppShell } from "../components/Shell";
import { api, formatClock } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Avatar, Icon, MonitorTile } from "../lib/icons";

function getYouTubeId(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

export function PartyPage() {
  const { slug = "agents-talk" } = useParams();
  const navigate = useNavigate();
  const { user, showToast } = useAuth();

  const [party, setParty] = useState<any>(null);
  const [queue, setQueue] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [livePeers, setLivePeers] = useState<any[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [posSec, setPosSec] = useState(1104);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [newPartyOpen, setNewPartyOpen] = useState(false);

  // Suggest video form
  const [sTitle, setSTitle] = useState("");
  const [sUrl, setSUrl] = useState("");
  // New party form
  const [npTitle, setNpTitle] = useState("");
  const [npUrl, setNpUrl] = useState("");

  const wsRef = useRef<WebSocket | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api(`/api/parties/${slug}`);
      setParty(d.party);
      setPosSec(d.party.positionSec || 0);
      setQueue(d.queue || []);
      setMessages(d.messages || []);
      setLivePeers(d.livePeers || []);
    } catch {
      showToast("Watch party not found");
    }
  }, [slug, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  // Local synced playback ticker
  useEffect(() => {
    if (!party || party.playbackState !== "playing") return;
    const iv = setInterval(() => {
      setPosSec((p) => Math.min(party.durationSec || 2890, p + 1));
    }, 1000);
    return () => clearInterval(iv);
  }, [party]);

  // Sync direct <video> element when playback changes
  useEffect(() => {
    const v = videoElRef.current;
    if (!v || !party) return;
    if (Math.abs(v.currentTime - posSec) > 2.5) v.currentTime = posSec;
    if (party.playbackState === "playing") v.play().catch(() => {});
    else v.pause();
  }, [party?.playbackState, party?.positionUpdatedAt]);

  // WebSocket for party chat, reactions, playback & queue sync
  useEffect(() => {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "join", channel: `party:${slug}` }));
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "presence:sync" || msg.type === "presence:join" || msg.type === "presence:leave") {
          setLivePeers(msg.peers || []);
        } else if (msg.type === "chat:message") {
          setMessages((prev) => (prev.some((m) => m.id === msg.message.id) ? prev : [...prev, msg.message]));
        } else if (msg.type === "party:playback") {
          setParty((p: any) => (p ? { ...p, ...msg.playback } : p));
          setPosSec(msg.playback.positionSec);
        } else if (msg.type === "party:queue_changed") {
          load();
        } else if (msg.type === "party:reaction") {
          showToast(`${msg.displayName} reacted ${msg.emoji}`);
        }
      } catch {}
    };

    return () => ws.close();
  }, [slug, load, showToast]);

  const hostPlayback = async (patch: Record<string, unknown>) => {
    try {
      const res = await api(`/api/parties/${slug}/playback`, {
        method: "POST",
        body: JSON.stringify(patch),
      });
      setParty((p: any) => ({ ...p, ...res.playback }));
      setPosSec(res.playback.positionSec);
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const vote = async (itemId: string) => {
    await api(`/api/parties/${slug}/queue/${itemId}/vote`, { method: "POST" });
    load();
  };

  const onSuggest = async (e: React.FormEvent) => {
    e.preventDefault();
    await api(`/api/parties/${slug}/queue`, {
      method: "POST",
      body: JSON.stringify({ title: sTitle, videoUrl: sUrl }),
    });
    setSTitle("");
    setSUrl("");
    setSuggestOpen(false);
    showToast("Added to queue");
    load();
  };

  const onCreateParty = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api<{ slug: string }>("/api/parties", {
      method: "POST",
      body: JSON.stringify({ title: npTitle, videoUrl: npUrl, videoTitle: npTitle }),
    });
    setNewPartyOpen(false);
    navigate(`/party/${res.slug}`);
  };

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = chatInput.trim();
    if (!body) return;
    setChatInput("");
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "chat", body }));
    } else {
      await api(`/api/parties/${slug}/messages`, { method: "POST", body: JSON.stringify({ body }) });
    }
  };

  const sendReact = (emoji: string) => {
    wsRef.current?.send(JSON.stringify({ type: "party:react", emoji }));
  };

  const ytId = party?.videoUrl ? getYouTubeId(party.videoUrl) : null;
  const pct = party?.durationSec ? Math.min(100, Math.round((posSec / party.durationSec) * 100)) : 38;

  const demoWatchers = [
    { name: "Priya N.", avatar: "p05", host: true, status: "host · controls" },
    { name: user?.displayName || "Mira K.", avatar: user?.avatar || "p02", you: true, status: "you" },
    { name: "Jonas R.", avatar: "p03", muted: true, status: "muted" },
    { name: "Kai W.", avatar: "p10", talking: true, status: "speaking" },
    { name: "Hana S.", avatar: "p07", isTerminal: true, terminalHtml: "<span class=p>hana</span> $ afk\nback in 5", status: "away" },
    { name: "Rafi Q.", avatar: "p12", status: "watching" },
  ];

  return (
    <AppShell nav="party">
      <div className="main">
        <div className="top">
          <h1 style={{ fontSize: 22 }}>Watch party</h1>
          <span className="sub">/ {party?.subtitle || "agents talk · hosted by Priya"}</span>
          <div className="sp" />
          <button type="button" className="btn" onClick={() => setNewPartyOpen(true)}>
            <Icon name="plus" size={15} /> New party
          </button>
          <button type="button" className="btn" onClick={load}>
            <Icon name="sync" size={15} /> In sync
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              navigator.clipboard?.writeText(location.href).catch(() => {});
              showToast("Party invite copied");
            }}
          >
            <Icon name="share" size={15} /> Invite
          </button>
          <button type="button" className="btn primary" onClick={() => navigate("/")}>
            <Icon name="leave" size={15} /> Leave
          </button>
        </div>

        <div className="stage">
          <div className="tvw">
            <figure className="mon tv">
              <div className="bz">
                <div className="scr">
                  {ytId ? (
                    <iframe
                      title={party.videoTitle}
                      src={`https://www.youtube.com/embed/${ytId}?start=${Math.floor(posSec)}&autoplay=${party.playbackState === "playing" ? 1 : 0}`}
                      style={{ width: "100%", height: "100%", border: 0 }}
                      allow="autoplay; encrypted-media"
                      allowFullScreen
                    />
                  ) : party?.videoSource === "video" && party.videoUrl ? (
                    <video
                      ref={videoElRef}
                      src={party.videoUrl}
                      controls={party.isHost}
                      style={{ width: "100%", height: "100%", objectFit: "contain", background: "#000" }}
                    />
                  ) : (
                    <div className="talkv">
                      <div className="vbar">
                        <i />
                        <i />
                        <i />
                        <span className="tt">{party?.videoTitle || "Agents, prompts & shipping · ep. 42"}</span>
                        <span className="sp" />
                        <span>1080p · talk + screen</span>
                      </div>
                      <div className="spk">
                        <img src="/assets/people/p08.jpg" alt="" />
                        <span className="who">
                          <b>guest</b> · Lena on agent refactors
                        </span>
                      </div>
                      <div className="codep">
                        <div className="fh">refactor.ts · agent diff</div>
                        <pre>
                          <span className="cm">{"// before: one 300-line handler"}</span>
                          {"\n"}
                          <span className="kw">export async function</span> <span className="fn">handle</span>(req) {"{\n"}
                          {"  "}
                          <span className="kw">const</span> body = <span className="kw">await</span> req.json(){"\n"}
                          <span className="hl">{"  // agent split this into steps"}</span>
                          <span className="hl">{"  const input = parse(body)"}</span>
                          <span className="hl">{"  const plan = await planSteps(input)"}</span>
                          <span className="hl">{"  return runSteps(plan)"}</span>
                          {"}"}
                        </pre>
                      </div>
                      <span className="chap">ch. 3 · refactoring</span>
                      <div className="sub">“...and then the agent just refactored the whole module.”</div>
                    </div>
                  )}

                  {/* Synced playback bar */}
                  <div
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      bottom: 0,
                      height: 44,
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "0 14px",
                      background: "linear-gradient(transparent, rgba(8,8,9,.9))",
                      color: "#fff",
                      zIndex: 5,
                    }}
                  >
                    <button
                      type="button"
                      disabled={!party?.isHost}
                      title={party?.isHost ? "Play / Pause" : "Host controls playback"}
                      onClick={() =>
                        hostPlayback({
                          playbackState: party?.playbackState === "playing" ? "paused" : "playing",
                          positionSec: posSec,
                        })
                      }
                    >
                      <Icon name={party?.playbackState === "playing" ? "pause" : "play"} size={16} />
                    </button>
                    <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 11.5 }}>
                      {formatClock(posSec)} / {formatClock(party?.durationSec || 2890)}
                    </span>
                    <div
                      style={{ flex: 1, height: 4, background: "rgba(255,255,255,0.22)", borderRadius: 99, cursor: party?.isHost ? "pointer" : "default" }}
                      onClick={(e) => {
                        if (!party?.isHost) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const ratio = (e.clientX - rect.left) / rect.width;
                        hostPlayback({ positionSec: Math.round(ratio * (party.durationSec || 2890)) });
                      }}
                    >
                      <div style={{ width: `${pct}%`, height: "100%", background: "var(--accent)", borderRadius: 99 }} />
                    </div>
                    <span style={{ color: "var(--ok)", fontFamily: "Geist Mono, monospace", fontSize: 11 }}>
                      ↻ synced
                    </span>
                  </div>
                </div>
                <figcaption className="chin">
                  <i className="led" />
                  <span className="nm">{party?.videoTitle || "Agents, prompts & shipping · ep. 42"}</span>
                  <span className="rt">
                    <span>{party?.videoSource || "demo"}</span>
                  </span>
                </figcaption>
              </div>
            </figure>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "14px 0 10px" }}>
            <div>
              <h2 style={{ fontFamily: "Fraunces, serif", fontWeight: 500, fontSize: 22 }}>{party?.title || "Friday night watch party"}</h2>
              <div style={{ fontFamily: "Geist Mono, monospace", fontSize: 11.5, color: "var(--ink-3)" }}>
                {demoWatchers.length + livePeers.length} watching together · host controls playback
              </div>
            </div>
            <div className="stack">
              <Avatar avatar="p05" size={26} />
              <Avatar avatar="p02" size={26} />
              <Avatar avatar="p03" size={26} />
              <Avatar avatar="p10" size={26} />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 10, marginBottom: 16 }}>
            {demoWatchers.map((w, idx) => (
              <MonitorTile
                key={idx}
                name={w.name}
                avatar={w.avatar}
                isHost={w.host}
                isYou={w.you}
                muted={w.muted}
                talking={w.talking}
                isTerminal={w.isTerminal}
                terminalHtml={w.terminalHtml}
              />
            ))}
          </div>

          <div className="pbot" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
            <div className="panel" style={{ paddingTop: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                <span className="qtheme-lbl">CHAPTERS</span>
                <span className="qtheme-lbl">ep. 42 · 48 min</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {(party?.chapters || []).map((c: any, idx: number) => (
                  <div
                    key={idx}
                    style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 13, cursor: party?.isHost ? "pointer" : "default" }}
                    onClick={() => party?.isHost && hostPlayback({ positionSec: c.sec, playbackState: "playing" })}
                  >
                    <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 11.5, color: "var(--ink-3)" }}>{c.time}</span>
                    <span style={{ flex: 1 }}>{c.title}</span>
                    {idx === 2 && <span className="tag" style={{ color: "var(--accent)" }}>now playing</span>}
                  </div>
                ))}
              </div>
            </div>

            <div className="panel" style={{ paddingTop: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                <span className="qtheme-lbl">UP NEXT IN THE QUEUE</span>
                <span className="qtheme-lbl">{queue.length} queued · host picks</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {queue.map((q) => (
                  <div key={q.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div className="qthumb">
                      <img src={`/assets/people/${q.thumbAvatar || "p05"}.jpg`} alt="" />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b style={{ display: "block", fontSize: 13.5 }}>{q.title}</b>
                      <small style={{ color: "var(--ink-3)", fontSize: 11.5 }}>{q.authorLabel}</small>
                    </div>
                    {party?.isHost && (
                      <button
                        type="button"
                        className="btn"
                        style={{ height: 30, padding: "0 10px", fontSize: 12 }}
                        onClick={() => hostPlayback({ videoUrl: q.videoUrl, videoTitle: q.title, positionSec: 0, playbackState: "playing" })}
                      >
                        Play
                      </button>
                    )}
                    <button
                      type="button"
                      className={"btn" + (q.userVoted ? " primary" : "")}
                      style={{ height: 30, padding: "0 10px", fontSize: 12 }}
                      onClick={() => vote(q.id)}
                    >
                      Vote · {q.votes}
                    </button>
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                <button type="button" className="btn" onClick={() => setSuggestOpen(true)}>
                  <Icon name="plus" size={14} /> Suggest a video
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right sidebar: Participants + Party Chat */}
        <aside className="side2" style={{ display: "flex", flexDirection: "column", minHeight: 0, paddingBottom: 22 }}>
          <div className="parts" style={{ marginBottom: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
              <span className="qtheme-lbl">IN THE PARTY</span>
              <span className="qtheme-lbl">{demoWatchers.length + livePeers.length}</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {demoWatchers.map((w, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
                  <Avatar avatar={w.avatar} size={24} />
                  <span style={{ flex: 1 }}>{w.name}</span>
                  <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 11, color: w.host ? "var(--accent)" : "var(--ink-3)" }}>
                    {w.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="chat" style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0, borderTop: "1px solid var(--hair)", paddingTop: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
              <span className="qtheme-lbl">PARTY CHAT</span>
              <span className="qtheme-lbl">{formatClock(posSec)}</span>
            </div>
            <div className="msgs" style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
              {messages.map((m) =>
                m.isSystem ? (
                  <div key={m.id} style={{ textAlign: "center", fontFamily: "Geist Mono, monospace", fontSize: 11, color: "var(--ink-3)" }}>
                    — {m.body} —
                  </div>
                ) : (
                  <div key={m.id} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                    <Avatar avatar={m.avatar} size={22} />
                    <div style={{ background: "var(--surface-2)", borderRadius: 10, padding: "6px 10px", fontSize: 12.5 }}>
                      <div style={{ fontSize: 11, color: "var(--accent)", fontWeight: 600 }}>{m.displayName}</div>
                      <div>{m.body}</div>
                    </div>
                  </div>
                )
              )}
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              {["🔥", "👏", "😂", "☕"].map((em) => (
                <button key={em} type="button" className="btn" style={{ height: 28, padding: "0 8px" }} onClick={() => sendReact(em)}>
                  {em}
                </button>
              ))}
            </div>
            <form onSubmit={sendChat} style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <input
                placeholder="Say something"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                style={{
                  flex: 1,
                  background: "var(--surface-2)",
                  border: "1px solid var(--hair2)",
                  borderRadius: 10,
                  padding: "8px 10px",
                  fontSize: 13,
                  outline: "none",
                }}
              />
              <button type="submit" className="btn primary" style={{ padding: "0 12px" }}>
                <Icon name="send" size={14} />
              </button>
            </form>
          </div>
        </aside>
      </div>

      {suggestOpen && (
        <div className="modal-backdrop" onClick={() => setSuggestOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>Suggest a video</h2>
            <p className="modal-sub">Paste a YouTube or direct video URL for the party to vote on.</p>
            <form onSubmit={onSuggest}>
              <div className="field">
                <label>Title</label>
                <input required placeholder="Building an MCP server in 20m" value={sTitle} onChange={(e) => setSTitle(e.target.value)} />
              </div>
              <div className="field">
                <label>YouTube or Video URL</label>
                <input required placeholder="https://www.youtube.com/watch?v=..." value={sUrl} onChange={(e) => setSUrl(e.target.value)} />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn" onClick={() => setSuggestOpen(false)}>Cancel</button>
                <button type="submit" className="btn primary">Add to queue</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {newPartyOpen && (
        <div className="modal-backdrop" onClick={() => setNewPartyOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>Start a watch party</h2>
            <p className="modal-sub">You&apos;ll be the host with synced play/pause/seek controls.</p>
            <form onSubmit={onCreateParty}>
              <div className="field">
                <label>Party title</label>
                <input required placeholder="Late night AI talks" value={npTitle} onChange={(e) => setNpTitle(e.target.value)} />
              </div>
              <div className="field">
                <label>YouTube or MP4 URL (optional)</label>
                <input placeholder="https://www.youtube.com/watch?v=..." value={npUrl} onChange={(e) => setNpUrl(e.target.value)} />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn" onClick={() => setNewPartyOpen(false)}>Cancel</button>
                <button type="submit" className="btn primary">Create party</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
