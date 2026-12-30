import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AppShell } from "../components/Shell";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Avatar, BrandIcon, Icon, MonitorTile } from "../lib/icons";
import { CodeBlock } from "../lib/highlight";

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

export function WatchPage() {
  const { id = "ls_luca" } = useParams();
  const navigate = useNavigate();
  const { showToast } = useAuth();

  const [stream, setStream] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [moreLive, setMoreLive] = useState<any[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const load = () => {
    api(`/api/streams/${id}`)
      .then((d) => {
        setStream(d.stream);
        setMessages(d.messages || []);
        setMoreLive(d.moreLive || []);
      })
      .catch(() => showToast("Stream not found"));
  };

  useEffect(() => {
    load();
  }, [id]);

  useEffect(() => {
    if (videoRef.current && remoteStream) {
      videoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  // WebSocket for live chat + WebRTC viewer signaling
  useEffect(() => {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/ws`);
    wsRef.current = ws;

    let retry: ReturnType<typeof setInterval> | null = null;
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "join", channel: `stream:${id}`, isHost: false }));
      ws.send(JSON.stringify({ type: "stream:watch" }));
      // Keep asking until the broadcaster answers (it may start after we joined).
      retry = setInterval(() => {
        if (pcRef.current && pcRef.current.connectionState === "connected") {
          if (retry) clearInterval(retry);
          return;
        }
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "stream:watch" }));
      }, 3000);
    };

    ws.onmessage = async (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "chat:message") {
          setMessages((prev) => (prev.some((m) => m.id === msg.message.id) ? prev : [...prev, msg.message]));
        } else if (msg.type === "rtc:offer") {
          pcRef.current?.close();
          const pc = new RTCPeerConnection(RTC_CONFIG);
          pcRef.current = pc;
          pc.ontrack = (e) => {
            if (e.streams[0]) setRemoteStream(e.streams[0]);
          };
          pc.onicecandidate = (e) => {
            if (e.candidate && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "rtc:ice", to: msg.from, candidate: e.candidate }));
            }
          };
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          const ans = await pc.createAnswer();
          await pc.setLocalDescription(ans);
          ws.send(JSON.stringify({ type: "rtc:answer", to: msg.from, sdp: ans }));
        } else if (msg.type === "rtc:ice" && msg.candidate && pcRef.current) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        } else if (msg.type === "stream:ended") {
          showToast("Stream has ended");
          load();
        }
      } catch {}
    };

    return () => {
      if (retry) clearInterval(retry);
      ws.close();
      pcRef.current?.close();
      pcRef.current = null;
      setRemoteStream(null);
    };
  }, [id]);

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = chatInput.trim();
    if (!body) return;
    setChatInput("");
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "chat", body }));
    } else {
      await api(`/api/streams/${id}/messages`, { method: "POST", body: JSON.stringify({ body }) });
    }
  };

  const toggleFollow = async () => {
    const res = await api<{ isFollowing: boolean }>(`/api/streams/${id}/follow`, { method: "POST" });
    setStream((s: any) => (s ? { ...s, host: { ...s.host, isFollowing: res.isFollowing } } : s));
    showToast(res.isFollowing ? "Following" : "Unfollowed");
  };

  const endStream = async () => {
    await api(`/api/streams/${id}/end`, { method: "POST" });
    showToast("Stream ended");
    navigate("/live");
  };

  return (
    <AppShell nav="watch">
      <div className="main">
        <div className="top">
          <button type="button" className="back" onClick={() => navigate("/live")}>
            <Icon name="left" size={16} />
          </button>
          <h1>Livestreams</h1>
          <span className="sub">
            / {stream?.host?.username || "live"} · {stream?.category || "coding"}
          </span>
          <div className="sp" />
          {stream?.isHost && stream.status === "live" && (
            <button type="button" className="btn" onClick={endStream}>
              End stream
            </button>
          )}
          <button
            type="button"
            className="btn"
            onClick={() => {
              navigator.clipboard?.writeText(location.href).catch(() => {});
              showToast("Stream link copied");
            }}
          >
            <Icon name="share" size={16} /> Share
          </button>
        </div>

        <div className="stage">
          <div className="player">
            <figure className="mon">
              <div className="bz">
                <div className="scr">
                  {remoteStream ? (
                    <video ref={videoRef} autoPlay playsInline style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  ) : stream?.codePreview ? (
                    <div className="code">
                      <div className="bar">
                        <span className="lv" style={{ position: "static", marginRight: 8 }}>Live</span>
                        <span className="tab on">{stream.codeTab || "page.tsx"}</span>
                        <span className="tab">terminal</span>
                      </div>
                      <div className="body">
                        <CodeBlock code={stream.codePreview} tab={stream.codeTab} />
                      </div>
                      <div className="pip">
                        <img src={`/assets/people/${stream.host.avatar}.jpg`} alt="" />
                      </div>
                    </div>
                  ) : (
                    <img className="ph" src={`/assets/people/${stream?.host?.avatar || "p11"}.jpg`} alt="" />
                  )}
                  <div className="ctl">
                    <Icon name="pause" size={16} />
                    <Icon name="sound" size={16} />
                    <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 11.5 }}>1:12:40</span>
                    <div style={{ flex: 1, height: 3, background: "rgba(255,255,255,0.2)", borderRadius: 99, overflow: "hidden" }}>
                      <div style={{ width: "100%", height: "100%", background: "var(--live)" }} />
                    </div>
                    <span style={{ color: "var(--live)", fontFamily: "Geist Mono, monospace", fontSize: 11.5 }}>● live</span>
                  </div>
                </div>
              </div>
            </figure>
          </div>

          {stream && (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 18 }}>
                <div style={{ flex: 1 }}>
                  <h2 style={{ fontFamily: "Fraunces, serif", fontWeight: 500, fontSize: 22 }}>{stream.title}</h2>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
                    <Avatar avatar={stream.host.avatar} size={32} />
                    <div>
                      <b style={{ display: "block", fontSize: 13.5 }}>{stream.host.displayName}</b>
                      <small style={{ color: "var(--ink-3)", fontSize: 12 }}>
                        {stream.host.followers.toLocaleString()} followers · live now
                      </small>
                    </div>
                    <button type="button" className="btn" onClick={toggleFollow} style={{ marginLeft: 8 }}>
                      {stream.host.isFollowing ? "Following" : "Follow"}
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn"
                  onClick={() => navigate("/party/agents-talk")}
                >
                  <Icon name="party" size={16} /> Watch together
                </button>
                <span className="btn" style={{ cursor: "default" }}>
                  <Icon name="users" size={15} /> {stream.viewerCount}
                </span>
              </div>

              <div className="panel setup" style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 22, paddingTop: 14 }}>
                <div>
                  <div className="qtheme-lbl">Building</div>
                  <div style={{ fontWeight: 500, marginTop: 4 }}>{stream.host.setup?.project?.title || stream.title}</div>
                </div>
                {stream.host.setup?.agents?.length > 0 && (
                  <div style={{ borderLeft: "1px solid var(--hair)", paddingLeft: 18 }}>
                    <div className="qtheme-lbl">Agents</div>
                    <div className="chips" style={{ marginTop: 6 }}>
                      {stream.host.setup.agents.map((a: any) => (
                        <span key={a.id} className="chip">
                          <BrandIcon name={a.icon} /> {a.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {stream.host.setup?.stack?.length > 0 && (
                  <div style={{ borderLeft: "1px solid var(--hair)", paddingLeft: 18 }}>
                    <div className="qtheme-lbl">Stack</div>
                    <div className="chips" style={{ marginTop: 6 }}>
                      {stream.host.setup.stack.slice(0, 3).map((s: any) => (
                        <span key={s.id} className="chip">
                          <BrandIcon name={s.icon} /> {s.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                <div className="sp" />
                <button type="button" className="btn" onClick={() => navigate(`/profile/${stream.host.username}`)}>
                  View full setup ›
                </button>
              </div>
            </>
          )}

          {moreLive.length > 0 && (
            <div className="morelv">
              <div className="sech">
                <h2 style={{ fontSize: 18 }}>More live now</h2>
                <span className="sub">{moreLive.length} more streaming</span>
                <div className="sp" />
                <button type="button" onClick={() => navigate("/live")} style={{ color: "var(--ink-3)", fontSize: 13 }}>
                  See all ›
                </button>
              </div>
              <div className="mlrow">
                {moreLive.map((m) => (
                  <div key={m.id} className="ml" onClick={() => navigate(`/live/${m.id}`)}>
                    <MonitorTile name={m.hostName} avatar={m.hostAvatar} />
                    <div className="tx">
                      <b>{m.title}</b>
                      <small>{m.hostName} · {m.category.toLowerCase()}</small>
                      <small>{m.viewerCount} watching</small>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right column: Live chat */}
        <aside className="side2" style={{ display: "flex", flexDirection: "column", minHeight: 0, paddingBottom: 22 }}>
          <div className="chat" style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
            <div className="hd" style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
              <span className="qtheme-lbl">LIVE CHAT</span>
              <span className="qtheme-lbl">{stream?.viewerCount || 0} here</span>
            </div>
            <div className="msgs" style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 10, paddingRight: 4 }}>
              {messages.map((m) =>
                m.isSystem ? (
                  <div key={m.id} style={{ textAlign: "center", fontFamily: "Geist Mono, monospace", fontSize: 11, color: "var(--ink-3)" }}>
                    — {m.body} —
                  </div>
                ) : (
                  <div key={m.id} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                    <Avatar avatar={m.avatar} size={24} />
                    <div style={{ background: "var(--surface-2)", borderRadius: 10, padding: "7px 10px", fontSize: 13 }}>
                      <div style={{ fontSize: 11.5, color: "var(--accent)", fontWeight: 600 }}>{m.displayName}</div>
                      <div>{m.body}</div>
                    </div>
                  </div>
                )
              )}
            </div>
            <form onSubmit={sendChat} style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <input
                placeholder="Send a message"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                style={{
                  flex: 1,
                  background: "var(--surface-2)",
                  border: "1px solid var(--hair2)",
                  borderRadius: 10,
                  padding: "9px 12px",
                  fontSize: 13,
                  outline: "none",
                }}
              />
              <button type="submit" className="btn primary" style={{ padding: "0 12px" }}>
                <Icon name="send" size={15} />
              </button>
            </form>
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
