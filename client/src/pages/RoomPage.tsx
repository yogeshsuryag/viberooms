import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AppShell } from "../components/Shell";
import { useAuth } from "../lib/auth";
import { api, formatClock } from "../lib/api";
import { Avatar, BrandIcon, Icon, MonitorTile } from "../lib/icons";
import { focusSounds } from "../lib/sounds";

const SOUNDS = ["Rain", "Keyboard", "Café", "Fireplace", "Brown noise"];
const PAGE_SIZE = 16;

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

export function RoomPage() {
  const { slug = "slow-evenings" } = useParams();
  const navigate = useNavigate();
  const { user, setActiveRoom, showToast } = useAuth();

  const [room, setRoom] = useState<any>(null);
  const [demoParticipants, setDemoParticipants] = useState<any[]>([]);
  const [livePeers, setLivePeers] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [newTask, setNewTask] = useState("");

  // Timer synced state
  const [timer, setTimer] = useState<any>(null);
  const [displaySec, setDisplaySec] = useState(1122);
  // Phase/round reached locally when the countdown rolled over since the last server sync
  const [livePhase, setLivePhase] = useState<{ phase: "focus" | "break"; round: number } | null>(null);

  // Paging
  const [page, setPage] = useState(0);

  // Local media & call controls
  const [muted, setMuted] = useState(false);
  const [videoOn, setVideoOn] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [activeSound, setActiveSound] = useState<string | null>(null);
  const [callSeconds, setCallSeconds] = useState(0);

  // Selected tile for "VIEWING SETUP"
  const [selectedSetup, setSelectedSetup] = useState<any>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const myPeerIdRef = useRef<string | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const livePeersRef = useRef<any[]>([]);
  const setupTargetRef = useRef<string | null>(null);
  useEffect(() => {
    livePeersRef.current = livePeers;
  }, [livePeers]);

  const loadRoom = useCallback(async () => {
    try {
      const data = await api(`/api/rooms/${slug}`);
      setRoom(data.room);
      setDemoParticipants(data.demoParticipants || []);
      setLivePeers(data.livePeers || []);
      setMessages(data.messages || []);
      setTimer(data.room.timer);
      setDisplaySec(data.room.timer.remainingSec);
      setActiveRoom({
        slug: data.room.slug,
        name: data.room.name,
        phase: data.room.timer.phase,
        remainingSec: data.room.timer.remainingSec,
      });

      // Load default viewing setup (Priya or first demo participant)
      const firstOther = data.demoParticipants?.find((p: any) => p.username !== user?.username);
      if (firstOther) {
        setupTargetRef.current = firstOther.username;
        api(`/api/profile/${firstOther.username}?context=rooms`)
          .then(setSelectedSetup)
          .catch(() => {});
      }
    } catch (err: any) {
      showToast(err.message || "Could not load room");
    }
  }, [slug, user?.username, setActiveRoom, showToast]);

  const loadTasks = useCallback(() => {
    api("/api/tasks").then((d) => setTasks(d.tasks || [])).catch(() => {});
  }, []);

  useEffect(() => {
    loadRoom();
    loadTasks();
  }, [loadRoom, loadTasks]);

  // "Join rooms with camera off" setting: when disabled, turn the camera on automatically.
  const autoCamTried = useRef(false);
  useEffect(() => {
    if (!user || autoCamTried.current) return;
    autoCamTried.current = true;
    if (user.joinCamOff) return;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        localStreamRef.current = stream;
        setLocalStream(stream);
        setVideoOn(true);
        sendState({ videoOn: true });
        await publishLocalStream(stream);
      } catch {
        /* no camera: stay on avatar tile */
      }
    })();
  }, [user?.id, user?.joinCamOff]);

  // Call duration ticker
  useEffect(() => {
    const t = setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  // Synced countdown timer (anchored to server-computed remainingSec at receipt)
  useEffect(() => {
    if (!timer) return;
    setDisplaySec(timer.remainingSec);
    setLivePhase(null);
    if (timer.status !== "running") return;
    const receivedAt = Date.now();
    const focusSec = Math.max(60, (timer.focusMinutes || 25) * 60);
    const breakSec = Math.max(60, (timer.breakMinutes || 5) * 60);
    const iv = setInterval(() => {
      const elapsed = Math.floor((Date.now() - receivedAt) / 1000);
      let next = timer.remainingSec - elapsed;
      let phase: "focus" | "break" = timer.phase;
      let round = timer.round;
      // When a phase runs out, roll into the next one (focus -> break -> next focus round).
      let guard = 0;
      while (next <= 0 && guard++ < 10000) {
        if (phase === "focus") {
          phase = "break";
          next += breakSec;
        } else {
          phase = "focus";
          round = round >= (timer.totalRounds || 4) ? 1 : round + 1;
          next += focusSec;
        }
      }
      setDisplaySec(next);
      if (phase !== timer.phase || round !== timer.round) {
        setLivePhase({ phase, round });
      }
      if (room) {
        setActiveRoom({ slug: room.slug, name: room.name, phase, remainingSec: next });
      }
    }, 500);
    return () => clearInterval(iv);
  }, [timer, room, setActiveRoom]);

  // WebRTC PeerConnection factory
  const ensurePeerConnection = useCallback((remotePeerId: string) => {
    let pc = pcsRef.current.get(remotePeerId);
    if (pc) return pc;
    pc = new RTCPeerConnection(RTC_CONFIG);
    // Always reserve a slot for our camera/mic so a peer that joins before we turn the
    // camera on can still receive our video later via replaceTrack (no renegotiation).
    const local = localStreamRef.current;
    const videoTrack = local?.getVideoTracks()[0] ?? null;
    const audioTrack = local?.getAudioTracks()[0] ?? null;
    pc.addTransceiver(videoTrack ?? "video", { direction: "sendrecv", streams: local ? [local] : [] });
    pc.addTransceiver(audioTrack ?? "audio", { direction: "sendrecv", streams: local ? [local] : [] });
    pc.onicecandidate = (ev) => {
      if (ev.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "rtc:ice", to: remotePeerId, candidate: ev.candidate }));
      }
    };
    pc.ontrack = (ev) => {
      const stream = ev.streams[0] ?? new MediaStream([ev.track]);
      setRemoteStreams((prev) => {
        const existing = prev[remotePeerId];
        if (existing && !existing.getTracks().includes(ev.track)) {
          existing.addTrack(ev.track);
          return { ...prev, [remotePeerId]: new MediaStream(existing.getTracks()) };
        }
        return { ...prev, [remotePeerId]: stream };
      });
      ev.track.onunmute = () => {
        setRemoteStreams((prev) => (prev[remotePeerId] ? { ...prev, [remotePeerId]: new MediaStream(prev[remotePeerId].getTracks()) } : prev));
      };
    };
    pcsRef.current.set(remotePeerId, pc);
    return pc;
  }, []);

  // WebSocket connection for room presence, chat, timer sync & WebRTC signaling
  useEffect(() => {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "join", channel: `room:${slug}`, muted: false, videoOn: false }));
    };

    ws.onmessage = async (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "hello") {
          myPeerIdRef.current = msg.peerId;
        } else if (msg.type === "presence:sync") {
          // Now that we are in the room channel, room-visibility setup items become readable.
          const first = setupTargetRef.current;
          if (first) api(`/api/profile/${first}?context=rooms`).then(setSelectedSetup).catch(() => {});
          setLivePeers(msg.peers || []);
        } else if (msg.type === "presence:join") {
          setLivePeers(msg.peers || []);
          // Existing members offer to the newcomer (the newcomer only answers), so both
          // sides never offer at once.
          if (msg.peer?.peerId && msg.peer.peerId !== myPeerIdRef.current) {
            const pc = ensurePeerConnection(msg.peer.peerId);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            ws.send(JSON.stringify({ type: "rtc:offer", to: msg.peer.peerId, sdp: offer }));
          }
        } else if (msg.type === "presence:update" || msg.type === "presence:leave") {
          setLivePeers(msg.peers || []);
          if (msg.type === "presence:leave" && msg.peerId) {
            pcsRef.current.get(msg.peerId)?.close();
            pcsRef.current.delete(msg.peerId);
            setRemoteStreams((prev) => {
              const copy = { ...prev };
              delete copy[msg.peerId];
              return copy;
            });
          }
        } else if (msg.type === "chat:message") {
          setMessages((prev) => (prev.some((m) => m.id === msg.message.id) ? prev : [...prev, msg.message]));
        } else if (msg.type === "timer:sync") {
          setTimer(msg.timer);
          setDisplaySec(msg.timer.remainingSec);
        } else if (msg.type === "rtc:offer") {
          const pc = ensurePeerConnection(msg.from);
          // Glare: both sides offered. The peer with the larger id is polite and rolls back.
          const collision = pc.signalingState !== "stable";
          const polite = (myPeerIdRef.current || "") > String(msg.from);
          if (collision && !polite) return;
          if (collision) await pc.setLocalDescription({ type: "rollback" } as RTCLocalSessionDescriptionInit).catch(() => {});
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          const ans = await pc.createAnswer();
          await pc.setLocalDescription(ans);
          ws.send(JSON.stringify({ type: "rtc:answer", to: msg.from, sdp: ans }));
        } else if (msg.type === "rtc:answer") {
          const pc = pcsRef.current.get(msg.from);
          if (pc) await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        } else if (msg.type === "rtc:ice" && msg.candidate) {
          const pc = pcsRef.current.get(msg.from);
          if (pc) await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        }
      } catch {}
    };

    return () => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "leave" }));
      }
      ws.close();
      pcsRef.current.forEach((pc) => pc.close());
      pcsRef.current.clear();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      focusSounds.stop();
    };
  }, [slug, ensurePeerConnection]);

  // Push local tracks into existing peer connections; offer only to peers we have no
  // connection with yet. Deterministic glare handling: the peer with the smaller id offers.
  const publishLocalStream = async (stream: MediaStream) => {
    const videoTrack = stream.getVideoTracks()[0] ?? null;
    const audioTrack = stream.getAudioTracks()[0] ?? null;
    for (const pc of pcsRef.current.values()) {
      for (const tr of pc.getTransceivers()) {
        const kind = tr.receiver.track?.kind;
        if (kind === "video") await tr.sender.replaceTrack(videoTrack).catch(() => {});
        if (kind === "audio") await tr.sender.replaceTrack(audioTrack).catch(() => {});
      }
    }
    for (const peer of livePeersRef.current) {
      if (peer.peerId === myPeerIdRef.current) continue;
      if (pcsRef.current.has(peer.peerId)) continue;
      const pc = ensurePeerConnection(peer.peerId);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      wsRef.current?.send(JSON.stringify({ type: "rtc:offer", to: peer.peerId, sdp: offer }));
    }
  };

  const sendState = (patch: Record<string, boolean>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "state", ...patch }));
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
    sendState({ muted: next });
  };

  const toggleVideo = async () => {
    if (videoOn) {
      localStreamRef.current?.getVideoTracks().forEach((t) => t.stop());
      setLocalStream(null);
      localStreamRef.current = null;
      setVideoOn(false);
      setScreenSharing(false);
      sendState({ videoOn: false, screenSharing: false });
      for (const pc of pcsRef.current.values()) {
        for (const tr of pc.getTransceivers()) {
          await tr.sender.replaceTrack(null).catch(() => {});
        }
      }
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setVideoOn(true);
      sendState({ videoOn: true });
      await publishLocalStream(stream);
    } catch {
      showToast("No camera available — staying on avatar/terminal tile");
    }
  };

  const toggleScreenShare = async () => {
    if (screenSharing) {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      setLocalStream(null);
      setScreenSharing(false);
      setVideoOn(false);
      sendState({ screenSharing: false, videoOn: false });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setScreenSharing(true);
      setVideoOn(true);
      sendState({ screenSharing: true, videoOn: true });
      await publishLocalStream(stream);
      stream.getVideoTracks()[0].onended = () => {
        setScreenSharing(false);
        setVideoOn(false);
        setLocalStream(null);
        sendState({ screenSharing: false, videoOn: false });
      };
    } catch {
      showToast("Screen share cancelled or unavailable");
    }
  };

  const toggleHand = () => {
    const next = !handRaised;
    setHandRaised(next);
    sendState({ handRaised: next });
  };

  const timerAction = async (action: "start" | "pause" | "skip") => {
    try {
      if (action === "skip" && curPhase === "focus" && room) {
        // Log focus session to DB when completing/skipping a focus block
        const activeTask = tasks.find((t) => t.isActive)?.title || "Focus block";
        await api("/api/sessions", {
          method: "POST",
          body: JSON.stringify({
            roomId: room.id,
            roomName: room.name,
            taskTitle: activeTask,
            durationMinutes: Math.max(5, Math.round((room.timer.focusMinutes * 60 - displaySec) / 60) || room.timer.focusMinutes),
            rounds: 1,
          }),
        }).catch(() => {});
      }
      const res = await api(`/api/rooms/${slug}/timer`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      setTimer(res.timer);
      setDisplaySec(res.timer.remainingSec);
    } catch {}
  };

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = chatInput.trim();
    if (!body) return;
    setChatInput("");
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "chat", body }));
    } else {
      const res = await api(`/api/rooms/${slug}/messages`, { method: "POST", body: JSON.stringify({ body }) });
      setMessages((prev) => [...prev, res.message]);
    }
  };

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTask.trim()) return;
    const t = await api("/api/tasks", { method: "POST", body: JSON.stringify({ title: newTask.trim() }) });
    setTasks((prev) => [...prev, t]);
    setNewTask("");
  };

  const toggleTask = async (t: any) => {
    await api(`/api/tasks/${t.id}`, { method: "PATCH", body: JSON.stringify({ done: !t.done }) });
    setTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)));
  };

  const copyInvite = () => {
    const url = `${location.origin}/rooms/${slug}?invite=${room?.inviteCode || ""}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    showToast("Invite link copied to clipboard");
  };

  // Combine current user + live remote peers + demo participants
  const allTiles = useMemo(() => {
    const tiles: any[] = [];
    // Other live WS peers (excluding current user)
    for (const p of livePeers) {
      if (p.userId === user?.id) continue;
      tiles.push({
        tileId: `live_${p.peerId}`,
        userId: p.userId,
        username: p.username,
        displayName: p.displayName,
        avatar: p.avatar,
        muted: p.muted,
        handRaised: p.handRaised,
        stream: p.videoOn || p.screenSharing ? remoteStreams[p.peerId] || null : null,
        isTerminal: !p.videoOn && !p.screenSharing,
        terminalHtml: `<span class=p>${p.username}@desk</span> $ focusing…\n<span class=g>● live in room</span>`,
      });
    }
    // Demo participants, placing "you" in slot 2 like app-v5
    const demos = demoParticipants.filter((d) => d.userId !== user?.id);
    const youTile = user
      ? {
          tileId: "self",
          userId: user.id,
          username: user.username,
          displayName: user.displayName,
          avatar: user.avatar,
          isYou: true,
          muted,
          handRaised,
          stream: localStream,
          isTerminal: !videoOn && !localStream && user.joinCamOff && user.showTerminalWhenCamOff,
          terminalHtml: `<span class=p>${user.username}@desk</span> $ shipping…`,
        }
      : null;

    if (demos.length >= 2 && youTile && !room?.isOneOnOne) {
      tiles.push(demos[0], demos[1], youTile, ...demos.slice(2));
    } else {
      if (youTile) tiles.push(youTile);
      tiles.push(...demos);
    }
    return tiles;
  }, [livePeers, demoParticipants, user, muted, handRaised, localStream, videoOn, remoteStreams, room?.isOneOnOne]);

  const totalPages = Math.max(1, Math.ceil(allTiles.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const visibleTiles = allTiles.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const nextPageTiles = allTiles.slice((safePage + 1) * PAGE_SIZE, (safePage + 1) * PAGE_SIZE + 4);
  const remainingAfterStrip = Math.max(0, allTiles.length - ((safePage + 1) * PAGE_SIZE + 4));

  const activeTaskTitle = tasks.find((t) => t.isActive)?.title || tasks.find((t) => !t.done)?.title || "Deep focus";
  const doneCount = tasks.filter((t) => t.done).length;
  const curPhase: "focus" | "break" = livePhase?.phase || timer?.phase || "focus";
  const curRound = livePhase?.round || timer?.round || 1;
  const totalSec = (curPhase === "break" ? timer?.breakMinutes || 5 : timer?.focusMinutes || 25) * 60;
  const pct = Math.min(100, Math.max(0, Math.round(((totalSec - displaySec) / totalSec) * 100)));

  return (
    <AppShell nav="room">
      <div className="main">
        <div className="top">
          <div className="title">
            <h1>{room?.name || "Slow evenings"}</h1>
            <div className="roommeta">
              <span>{room?.modeLabel || "quiet room · pomodoro 25/5"}</span>
              <span>·</span>
              <span>{allTiles.length} focusing</span>
            </div>
          </div>
          <div className="sp" />
          <button type="button" className="btn" onClick={() => setChatOpen((v) => !v)}>
            <Icon name="users" />
            People · {allTiles.length}
          </button>
          <button type="button" className="btn" onClick={copyInvite}>
            <Icon name="share" />
            Invite <span className="k">⌘I</span>
          </button>
        </div>

        <div className="stage">
          <div className={"grid" + (room?.isOneOnOne ? " one-on-one" : "")}>
            {visibleTiles.map((t) => (
              <MonitorTile
                key={t.tileId}
                name={t.displayName}
                avatar={t.avatar}
                isYou={t.isYou}
                isTerminal={t.isTerminal}
                terminalFile={t.terminalFile}
                terminalHtml={t.terminalHtml}
                muted={t.muted}
                talking={t.talking}
                handRaised={t.handRaised}
                agentIcon={t.agentIcon}
                projectLabel={t.projectLabel}
                stream={t.stream}
                mutedVideo={t.isYou}
                onClick={() => {
                  setupTargetRef.current = t.username;
                  api(`/api/profile/${t.username}?context=rooms`)
                    .then(setSelectedSetup)
                    .catch(() => {});
                }}
              />
            ))}
          </div>

          {!room?.isOneOnOne && totalPages > 1 && (
            <div className="nextpg">
              <div className="nh">
                <span>
                  UP NEXT · PAGE {Math.min(totalPages, safePage + 2)} · {Math.max(0, allTiles.length - (safePage + 1) * PAGE_SIZE)} more focusing
                </span>
                <div className="pager">
                  <div className="pg">
                    {Array.from({ length: totalPages }).map((_, idx) => (
                      <i
                        key={idx}
                        className={idx === safePage ? "on" : ""}
                        style={{ cursor: "pointer" }}
                        onClick={() => setPage(idx)}
                      />
                    ))}
                  </div>
                  <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 11.5, color: "var(--ink-3)" }}>
                    page {safePage + 1} of {totalPages} · showing {visibleTiles.length} of {allTiles.length}
                  </span>
                  <button
                    type="button"
                    className="btn"
                    style={{ height: 28, padding: "0 8px" }}
                    disabled={safePage === 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                  >
                    <Icon name="left" size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn"
                    style={{ height: 28, padding: "0 8px" }}
                    disabled={safePage >= totalPages - 1}
                    onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  >
                    <Icon name="right" size={14} />
                  </button>
                </div>
              </div>
              <div className="strip">
                {nextPageTiles.map((t) => (
                  <MonitorTile
                    key={t.tileId}
                    name={t.displayName}
                    avatar={t.avatar}
                    isTerminal={t.isTerminal}
                    terminalHtml={t.terminalHtml}
                    agentIcon={t.agentIcon}
                    onClick={() => setPage(Math.min(totalPages - 1, safePage + 1))}
                  />
                ))}
                {remainingAfterStrip > 0 && (
                  <button
                    type="button"
                    className="more"
                    onClick={() => setPage(Math.min(totalPages - 1, safePage + 1))}
                  >
                    <b>+{remainingAfterStrip}</b>
                    <small>more focusing</small>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right rail: Timer, Tasks, Focus sounds, Viewing setup */}
        <aside className="rail">
          <div className="panel timer">
            <div className="hd">
              <span className="lbl">{curPhase === "break" ? "BREAK" : "FOCUS"}</span>
              <span className="st">
                <i />
                {timer?.status === "paused" ? "paused" : curPhase === "break" ? "on break" : "focusing"}
              </span>
            </div>
            <div className="clk">{formatClock(displaySec)}</div>
            <div className="task">{activeTaskTitle}</div>
            <div className="prog">
              <i style={{ width: `${pct}%` }} />
            </div>
            <div className="ctl">
              <button
                type="button"
                className="btn primary"
                onClick={() => timerAction(timer?.status === "running" ? "pause" : "start")}
              >
                {timer?.status === "running" ? "Pause" : "Start"}
              </button>
              <button type="button" className="btn" onClick={() => timerAction("skip")}>
                Skip
              </button>
              <span className="rd">
                round {curRound}/{timer?.totalRounds || 4}
              </span>
            </div>
          </div>

          <div className="panel tasks">
            <div className="hd">
              <span className="lbl">TODAY&apos;S TASKS</span>
              <span className="cnt">
                {doneCount} / {tasks.length}
              </span>
            </div>
            {tasks.map((t) => (
              <div key={t.id} className={"t" + (t.done ? " done" : "")} onClick={() => toggleTask(t)}>
                <span className="chk">{t.done && <Icon name="check" size={12} />}</span>
                <span className="tx">{t.title}</span>
                <span className="tm">{t.minutesSpent ? `${t.minutesSpent}m` : "—"}</span>
              </div>
            ))}
            <form onSubmit={addTask} style={{ display: "flex", gap: 6, marginTop: 8 }}>
              <input
                placeholder="+ Add task"
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
                style={{
                  flex: 1,
                  background: "var(--surface-2)",
                  border: "1px solid var(--hair)",
                  borderRadius: 8,
                  padding: "6px 9px",
                  fontSize: 12.5,
                  outline: "none",
                }}
              />
            </form>
          </div>

          <div className="panel sounds">
            <div className="hd">
              <span className="lbl">FOCUS SOUNDS</span>
            </div>
            <div className="chips">
              {SOUNDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={"fchip" + (activeSound === s ? " on" : "")}
                  onClick={() => setActiveSound(focusSounds.toggle(s))}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {selectedSetup && (
            <div className="panel setup">
              <div className="hd">
                <span className="lbl">VIEWING SETUP</span>
              </div>
              <div className="who">
                <Avatar avatar={selectedSetup.user.avatar} size={30} />
                <div>
                  <b>{selectedSetup.user.displayName}</b>
                  <small>shared with this room</small>
                </div>
                <button
                  type="button"
                  className="open"
                  onClick={() => navigate(`/profile/${selectedSetup.user.username}`)}
                >
                  Open ›
                </button>
              </div>
              {selectedSetup.setup.project && (
                <div className="proj">{selectedSetup.setup.project.title}</div>
              )}
              <div className="chips" style={{ marginTop: 10 }}>
                {selectedSetup.setup.agents.map((a: any) => (
                  <span key={a.id} className="chip">
                    <BrandIcon name={a.icon} /> {a.name}
                  </span>
                ))}
                {selectedSetup.setup.stack.slice(0, 2).map((s: any) => (
                  <span key={s.id} className="chip">
                    <BrandIcon name={s.icon} /> {s.name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Bottom call controls bar */}
        <div className="bar">
          <div className="hints">
            <span className="k">M</span> mute · <span className="k">Space</span> pause
          </div>
          <div className="dock">
            <div className="live-pill">
              <i /> In call · {formatClock(callSeconds)}
            </div>
            <div className="btns">
              <button type="button" className={"cb" + (muted ? " off" : "")} onClick={toggleMute}>
                <Icon name={muted ? "micoff" : "mic"} />
                <span>{muted ? "Unmute" : "Mute"}</span>
              </button>
              <button type="button" className={"cb" + (!videoOn ? " off" : "")} onClick={toggleVideo}>
                <Icon name={videoOn ? "cam" : "camoff"} />
                <span>{videoOn ? "Stop video" : "Start video"}</span>
              </button>
              <button type="button" className={"cb" + (screenSharing ? " on" : "")} onClick={toggleScreenShare}>
                <Icon name="screen" />
                <span>{screenSharing ? "Stop share" : "Share screen"}</span>
              </button>
              <button type="button" className={"cb" + (chatOpen ? " on" : "")} onClick={() => setChatOpen((v) => !v)}>
                <Icon name="chat" />
                <span>Chat{messages.length ? ` (${messages.length})` : ""}</span>
              </button>
              <button type="button" className={"cb" + (handRaised ? " on" : "")} onClick={toggleHand}>
                <Icon name="hand" />
                <span>Raise hand</span>
              </button>
              <button
                type="button"
                className="cb leave"
                onClick={() => {
                  setActiveRoom(null);
                  navigate("/");
                }}
              >
                <Icon name="leave" />
                <span>Leave</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Realtime Room Chat Drawer */}
      {chatOpen && (
        <div className="room-chat-drawer" data-testid="room-chat-drawer">
          <div className="room-chat-hd">
            <span>Room chat · {room?.name}</span>
            <button type="button" onClick={() => setChatOpen(false)}>✕</button>
          </div>
          <div className="room-chat-msgs" data-testid="room-chat-messages">
            {messages.map((m) => (
              <div key={m.id} className="room-chat-msg">
                <Avatar avatar={m.avatar} size={24} />
                <div className="b">
                  <strong>{m.displayName}</strong>
                  <span>{m.body}</span>
                </div>
              </div>
            ))}
          </div>
          <form className="room-chat-form" onSubmit={sendChat}>
            <input
              data-testid="room-chat-input"
              placeholder="Say something to the room…"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
            />
            <button type="submit" className="btn primary" data-testid="room-chat-send" style={{ height: 34, padding: "0 12px" }}>
              <Icon name="send" size={14} />
            </button>
          </form>
        </div>
      )}
    </AppShell>
  );
}
