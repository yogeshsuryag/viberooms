import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppShell } from "../components/Shell";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Icon } from "../lib/icons";

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

export function GoLivePage() {
  const { user, showToast } = useAuth();
  const navigate = useNavigate();

  const [source, setSource] = useState<"camera" | "screen_cam" | "screen">("camera");
  const [title, setTitle] = useState("Shipping onboarding, late night build");
  const [category, setCategory] = useState("Build in public");
  const [visibility, setVisibility] = useState<"public" | "unlisted">("public");
  const [tags, setTags] = useState(["cursor", "next.js", "cozy"]);
  const [newTag, setNewTag] = useState("");
  const [showSetup, setShowSetup] = useState(true);
  const [showProject, setShowProject] = useState(true);
  const [showTimer, setShowTimer] = useState(false);
  const [allowParties, setAllowParties] = useState(true);
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const [liveStreamId, setLiveStreamId] = useState<string | null>(null);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [micId, setMicId] = useState("");
  const [camId, setCamId] = useState("");
  const [micOn, setMicOn] = useState(true);
  const [micLevel, setMicLevel] = useState(0);
  const previewRef = useRef<MediaStream | null>(null);
  const liveStreamIdRef = useRef<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());

  useEffect(() => {
    if (videoRef.current && previewStream) {
      videoRef.current.srcObject = previewStream;
    }
  }, [previewStream]);

  useEffect(() => {
    return () => {
      previewStream?.getTracks().forEach((t) => t.stop());
      wsRef.current?.close();
      pcsRef.current.forEach((pc) => pc.close());
    };
  }, []);

  const refreshDevices = async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setMics(list.filter((d) => d.kind === "audioinput"));
      setCams(list.filter((d) => d.kind === "videoinput"));
    } catch {}
  };

  useEffect(() => {
    refreshDevices();
    navigator.mediaDevices?.addEventListener?.("devicechange", refreshDevices);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", refreshDevices);
  }, []);

  // Microphone level meter
  useEffect(() => {
    const track = previewStream?.getAudioTracks()[0];
    if (!track) {
      setMicLevel(0);
      return;
    }
    let raf = 0;
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(new MediaStream([track]));
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += (v - 128) * (v - 128);
        setMicLevel(Math.min(100, Math.round(Math.sqrt(sum / buf.length) * 4)));
        raf = requestAnimationFrame(tick);
      };
      tick();
    } catch {}
    return () => {
      cancelAnimationFrame(raf);
      ctx?.close().catch(() => {});
    };
  }, [previewStream]);

  const audioConstraint = (id = micId) => (id ? { deviceId: { exact: id } } : true);
  const videoConstraint = (id = camId) => (id ? { deviceId: { exact: id } } : true);

  const applyPreview = (st: MediaStream | null) => {
    previewRef.current = st;
    if (st) {
      st.getAudioTracks().forEach((t) => (t.enabled = micOn));
      refreshDevices();
    }
    setPreviewStream(st);
  };

  const selectSource = async (s: "camera" | "screen_cam" | "screen", mic = micId, cam = camId) => {
    setSource(s);
    previewStream?.getTracks().forEach((t) => t.stop());
    try {
      if (s === "screen" || s === "screen_cam") {
        const st = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        const micStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint(mic) }).catch(() => null);
        micStream?.getAudioTracks().forEach((t) => st.addTrack(t));
        if (s === "screen_cam") {
          const camStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint(cam) }).catch(() => null);
          camStream?.getVideoTracks().forEach((t) => st.addTrack(t));
        }
        applyPreview(st);
      } else {
        const st = await navigator.mediaDevices.getUserMedia({ video: videoConstraint(cam), audio: audioConstraint(mic) });
        applyPreview(st);
      }
    } catch {
      applyPreview(null);
      showToast("Preview camera/screen unavailable — using fallback preview");
    }
  };

  const startStreaming = async () => {
    try {
      const res = await api<{ id: string }>("/api/streams", {
        method: "POST",
        body: JSON.stringify({
          title,
          category,
          visibility,
          tags,
          showSetup,
          showProject,
          showTimer,
          allowWatchParties: allowParties,
        }),
      });
      setLiveStreamId(res.id);
      liveStreamIdRef.current = res.id;
      let media = previewRef.current;
      if (!media) {
        media = await navigator.mediaDevices
          .getUserMedia({ video: source !== "screen" ? videoConstraint() : false, audio: audioConstraint() })
          .catch(() => null);
        if (media) applyPreview(media);
      }
      const outbound = media;
      showToast("You are live! Broadcasting via WebRTC.");

      // Connect as WebRTC host broadcaster for viewers joining /live/:id
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${proto}//${location.host}/ws`);
      wsRef.current = ws;
      ws.onopen = () => {
        ws.send(JSON.stringify({ type: "join", channel: `stream:${res.id}`, isHost: true }));
      };
      ws.onmessage = async (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.type === "stream:watch" && msg.from) {
          const pc = new RTCPeerConnection(RTC_CONFIG);
          pcsRef.current.set(msg.from, pc);
          if (outbound) outbound.getTracks().forEach((t) => pc.addTrack(t, outbound));
          else {
            pc.addTransceiver("video", { direction: "sendonly" });
            pc.addTransceiver("audio", { direction: "sendonly" });
          }
          pc.onicecandidate = (e) => {
            if (e.candidate) ws.send(JSON.stringify({ type: "rtc:ice", to: msg.from, candidate: e.candidate }));
          };
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          ws.send(JSON.stringify({ type: "rtc:offer", to: msg.from, sdp: offer }));
        } else if (msg.type === "rtc:answer") {
          const pc = pcsRef.current.get(msg.from);
          if (pc) await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        } else if (msg.type === "rtc:ice" && msg.candidate) {
          const pc = pcsRef.current.get(msg.from);
          if (pc) await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        }
      };
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const endLive = async () => {
    if (!liveStreamId) return;
    await api(`/api/streams/${liveStreamId}/end`, { method: "POST" });
    setLiveStreamId(null);
    wsRef.current?.close();
    showToast("Stream ended");
    navigate("/live");
  };

  return (
    <AppShell nav="golive">
      <div className="main">
        <div className="top">
          <h1>Go live</h1>
          <span className="sub">set up your stream · nothing is public until you start</span>
          <div className="sp" />
          <button type="button" className="btn" onClick={() => navigate("/live")}>
            Back to streams
          </button>
        </div>

        <div className="gl">
          <div className="left">
            <div className="preview">
              <figure className="mon">
                <div className="bz">
                  <div className="scr">
                    <span className="tag2">
                      {liveStreamId ? "● LIVE" : `preview · ${source.replace("_", " + ")}`}
                    </span>
                    <div className="prev-cam">
                      {previewStream ? (
                        <video ref={videoRef} autoPlay playsInline muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      ) : (
                        <img src={`/assets/people/${user?.avatar || "p02"}.jpg`} alt="" />
                      )}
                    </div>
                  </div>
                  <figcaption className="chin">
                    <i className="led" />
                    <span className="nm">{user?.displayName || "Mira K."}</span>
                    <span className="you">you</span>
                  </figcaption>
                </div>
              </figure>
            </div>

            <div className="src">
              <button type="button" className={"opt" + (source === "camera" ? " on" : "")} onClick={() => selectSource("camera")}>
                <Icon name="cam" />
                <div style={{ textAlign: "left" }}>
                  <b style={{ display: "block", fontSize: 13.5 }}>Camera</b>
                  <small style={{ color: "var(--ink-3)", fontSize: 11.5 }}>Webcam · 1080p</small>
                </div>
              </button>
              <button type="button" className={"opt" + (source === "screen_cam" ? " on" : "")} onClick={() => selectSource("screen_cam")}>
                <Icon name="screen" />
                <div style={{ textAlign: "left" }}>
                  <b style={{ display: "block", fontSize: 13.5 }}>Screen + camera</b>
                  <small style={{ color: "var(--ink-3)", fontSize: 11.5 }}>Share a window</small>
                </div>
              </button>
              <button type="button" className={"opt" + (source === "screen" ? " on" : "")} onClick={() => selectSource("screen")}>
                <Icon name="grid" />
                <div style={{ textAlign: "left" }}>
                  <b style={{ display: "block", fontSize: 13.5 }}>Screen only</b>
                  <small style={{ color: "var(--ink-3)", fontSize: 11.5 }}>Camera off</small>
                </div>
              </button>
            </div>

            <div className="panel" style={{ borderTop: "1px solid var(--hair)", paddingTop: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                <span className="qtheme-lbl">BEFORE YOU GO LIVE</span>
                <span className="qtheme-lbl">WebRTC direct · best for up to ~10 viewers</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, fontSize: 13 }}>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
                    <span>✓ Title added</span>
                    <span style={{ color: "var(--ink-3)" }}>{title ? "done" : "needed"}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
                    <span>✓ WebSocket signaling</span>
                    <span style={{ color: "var(--ok)" }}>ready</span>
                  </div>
                </div>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
                    <span>✓ Setup overlay</span>
                    <span style={{ color: "var(--ink-3)" }}>{showSetup ? "on" : "off"}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
                    <span>✓ Visibility</span>
                    <span style={{ color: "var(--ink-3)" }}>{visibility}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="panel" style={{ borderLeft: "1px solid var(--hair)", paddingLeft: 24, display: "flex", flexDirection: "column" }}>
            <h2 style={{ fontFamily: "Fraunces, serif", fontWeight: 500, fontSize: 22, marginBottom: 14 }}>Stream details</h2>

            <div className="field">
              <label>Title</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div className="field">
                <label>Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="Build in public">Build in public</option>
                  <option value="Coding">Coding</option>
                  <option value="Agents">Agents</option>
                  <option value="Design">Design</option>
                  <option value="Chill">Chill</option>
                </select>
              </div>
              <div className="field">
                <label>Visibility</label>
                <select value={visibility} onChange={(e) => setVisibility(e.target.value as any)}>
                  <option value="public">Public</option>
                  <option value="unlisted">Unlisted</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label>Tags</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                {tags.map((t) => (
                  <span key={t} className="tag" onClick={() => setTags(tags.filter((x) => x !== t))} style={{ cursor: "pointer" }}>
                    {t} ×
                  </span>
                ))}
                <input
                  placeholder="+ add"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newTag.trim()) {
                      e.preventDefault();
                      setTags([...tags, newTag.trim()]);
                      setNewTag("");
                    }
                  }}
                  style={{ width: 90, padding: "4px 8px", fontSize: 12 }}
                />
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13.5 }}>
                <span>My setup (agents &amp; stack)</span>
                <button type="button" className={"sw" + (showSetup ? " on" : "")} onClick={() => setShowSetup((v) => !v)} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13.5 }}>
                <span>Current project</span>
                <button type="button" className={"sw" + (showProject ? " on" : "")} onClick={() => setShowProject((v) => !v)} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13.5 }}>
                <span>Focus timer overlay</span>
                <button type="button" className={"sw" + (showTimer ? " on" : "")} onClick={() => setShowTimer((v) => !v)} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13.5 }}>
                <span>Allow watch parties</span>
                <button type="button" className={"sw" + (allowParties ? " on" : "")} onClick={() => setAllowParties((v) => !v)} />
              </div>
            </div>

            <div className="devices" style={{ marginTop: 18, borderTop: "1px solid var(--hair)", paddingTop: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <span className="qtheme-lbl">DEVICES</span>
                <button
                  type="button"
                  className="btn"
                  style={{ height: 26, padding: "0 9px", fontSize: 11.5 }}
                  onClick={() => selectSource(source === "screen" ? "camera" : source)}
                >
                  {previewStream ? "Restart preview" : "Test camera & mic"}
                </button>
              </div>
              <div className="field">
                <label>Microphone</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <select
                    data-testid="golive-mic"
                    value={micId}
                    style={{ flex: 1, minWidth: 0 }}
                    onChange={(e) => {
                      setMicId(e.target.value);
                      if (previewRef.current) selectSource(source, e.target.value, camId);
                    }}
                  >
                    <option value="">Default microphone</option>
                    {mics.map((m, i) => (
                      <option key={m.deviceId || i} value={m.deviceId}>
                        {m.label || `Microphone ${i + 1}`}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className={"btn" + (micOn ? "" : " off")}
                    style={{ height: 34, padding: "0 10px" }}
                    aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
                    onClick={() => {
                      const next = !micOn;
                      setMicOn(next);
                      previewRef.current?.getAudioTracks().forEach((t) => (t.enabled = next));
                    }}
                  >
                    <Icon name={micOn ? "mic" : "micoff"} size={15} />
                  </button>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                  <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 10.5, color: "var(--ink-3)" }}>input</span>
                  <div style={{ flex: 1, height: 5, borderRadius: 99, background: "var(--surface-2)", overflow: "hidden" }}>
                    <div
                      data-testid="golive-mic-level"
                      style={{
                        width: `${micOn ? micLevel : 0}%`,
                        height: "100%",
                        background: "var(--ok)",
                        transition: "width 80ms linear",
                      }}
                    />
                  </div>
                  <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 10.5, color: "var(--ink-3)" }}>
                    {previewStream?.getAudioTracks().length ? (micOn ? "live" : "muted") : "not tested"}
                  </span>
                </div>
              </div>
              <div className="field">
                <label>Camera</label>
                <select
                  data-testid="golive-cam"
                  value={camId}
                  onChange={(e) => {
                    setCamId(e.target.value);
                    if (previewRef.current && source !== "screen") selectSource(source, micId, e.target.value);
                  }}
                >
                  <option value="">Default camera</option>
                  {cams.map((c, i) => (
                    <option key={c.deviceId || i} value={c.deviceId}>
                      {c.label || `Camera ${i + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ marginTop: "auto", paddingTop: 20, display: "flex", flexDirection: "column", gap: 10 }}>
              {liveStreamId ? (
                <>
                  <button type="button" className="btn primary" style={{ width: "100%", justifyContent: "center", height: 42 }} onClick={() => navigate(`/live/${liveStreamId}`)}>
                    Open watch page
                  </button>
                  <button type="button" className="btn" style={{ width: "100%", justifyContent: "center" }} onClick={endLive}>
                    End stream
                  </button>
                </>
              ) : (
                <button type="button" className="btn primary" style={{ width: "100%", justifyContent: "center", height: 44 }} onClick={startStreaming}>
                  <Icon name="live" /> Start streaming
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
