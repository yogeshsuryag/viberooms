import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppShell } from "../components/Shell";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Avatar, BrandIcon, Icon, MonitorTile } from "../lib/icons";
import { CodeBlock } from "../lib/highlight";

const TABS = ["Live", "Scheduled", "Replays", "Following"];
const CATS = ["", "Coding", "Agents", "Design", "Chill"];

export function LivePage() {
  const navigate = useNavigate();
  const { showToast } = useAuth();
  const [tab, setTab] = useState("Live");
  const [category, setCategory] = useState("");
  const [data, setData] = useState<any>({ live: [], scheduled: [], replays: [], liveCount: 0 });

  const load = () => {
    const q = new URLSearchParams();
    if (category) q.set("category", category);
    if (tab === "Following") q.set("tab", "following");
    api(`/api/streams?${q.toString()}`).then(setData).catch(() => {});
  };

  useEffect(() => {
    load();
  }, [tab, category]);

  const toggleFollow = async (streamId: string) => {
    const res = await api<{ isFollowing: boolean }>(`/api/streams/${streamId}/follow`, { method: "POST" });
    showToast(res.isFollowing ? "Following streamer" : "Unfollowed");
    load();
  };

  const toggleRemind = async (streamId: string) => {
    const res = await api<{ reminded: boolean }>("/api/reminders/toggle", {
      method: "POST",
      body: JSON.stringify({ targetType: "stream", targetId: streamId }),
    });
    showToast(res.reminded ? "Reminder set" : "Reminder removed");
    load();
  };

  const startWatchPartyFromStream = async (stream: any) => {
    const res = await api<{ slug: string }>("/api/parties", {
      method: "POST",
      body: JSON.stringify({
        title: `Watch party · ${stream.title}`,
        videoTitle: stream.title,
        videoUrl: "",
      }),
    });
    navigate(`/party/${res.slug}`);
  };

  const featured = data.live?.[0];
  const channels = data.live?.slice(1) || [];

  return (
    <AppShell nav="live">
      <div className="main">
        <div className="top">
          <h1>Livestreams</h1>
          <span className="sub">
            {data.liveCount} live · {data.scheduled?.length || 0} scheduled this week
          </span>
          <div className="sp" />
          <div className="pills">
            {TABS.map((t) => (
              <button key={t} type="button" className={"pill" + (tab === t ? " on" : "")} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </div>
          <button type="button" className="btn primary" onClick={() => navigate("/live/go")}>
            <Icon name="live" />
            Go live
          </button>
        </div>

        {featured && (tab === "Live" || tab === "Following") && (
          <div className="panel feat">
            <div className="scrw">
              <figure className="mon" onClick={() => navigate(`/live/${featured.id}`)} style={{ cursor: "pointer" }}>
                <div className="bz">
                  <div className="scr">
                    <span className="lv">Live</span>
                    {featured.codePreview ? (
                      <div className="code">
                        <div className="bar">
                          <span className="tab on">{featured.codeTab || "page.tsx"}</span>
                          <span className="tab">terminal</span>
                          <span className="sp" />
                          <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 11, color: "var(--ink-3)" }}>
                            1:12:40
                          </span>
                        </div>
                        <div className="body">
                          <CodeBlock code={featured.codePreview} tab={featured.codeTab} />
                        </div>
                        <div className="pip">
                          <img src={`/assets/people/${featured.host.avatar}.jpg`} alt="" />
                        </div>
                      </div>
                    ) : (
                      <img className="ph" src={`/assets/people/${featured.host.avatar}.jpg`} alt="" />
                    )}
                    <span className="vw">{featured.viewerCount} watching</span>
                  </div>
                  <figcaption className="chin">
                    <i className="led" />
                    <span className="nm">{featured.host.displayName}</span>
                    {featured.host.setup?.project?.tileLabel && (
                      <span className="rt">
                        {featured.host.setup.agents?.[0]?.icon && <BrandIcon name={featured.host.setup.agents[0].icon} />}
                        <span>{featured.host.setup.project.tileLabel}</span>
                      </span>
                    )}
                  </figcaption>
                </div>
              </figure>
            </div>
            <div className="info">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className="lv" style={{ position: "static" }}>Live</span>
                {featured.tags?.[0] && <span className="tag">{featured.tags[0]}</span>}
              </div>
              <h2>{featured.title}</h2>
              <div className="who">
                <Avatar avatar={featured.host.avatar} size={36} />
                <div>
                  <b>{featured.host.displayName}</b>
                  <small>
                    @{featured.host.username} · {featured.host.followers.toLocaleString()} followers
                  </small>
                </div>
                <div className="sp" />
                <button type="button" className="btn" onClick={() => toggleFollow(featured.id)}>
                  {featured.host.isFollowing ? "Following" : "Follow"}
                </button>
              </div>
              <div className="setup" style={{ marginTop: 18 }}>
                <div style={{ fontFamily: "Geist Mono, monospace", fontSize: 10.5, letterSpacing: "0.08em", color: "var(--ink-3)", marginBottom: 8 }}>
                  {featured.host.displayName.split(" ")[0].toUpperCase()}&apos;S SETUP
                </div>
                <div className="chips">
                  {(featured.host.setup?.agents || []).map((a: any) => (
                    <span key={a.id} className="chip">
                      <BrandIcon name={a.icon} /> {a.name}
                    </span>
                  ))}
                  {(featured.host.setup?.stack || []).slice(0, 2).map((s: any) => (
                    <span key={s.id} className="chip">
                      <BrandIcon name={s.icon} /> {s.name}
                    </span>
                  ))}
                </div>
              </div>
              <div style={{ display: "flex", gap: 10, marginTop: "auto", paddingTop: 16 }}>
                <button type="button" className="btn primary" onClick={() => navigate(`/live/${featured.id}`)}>
                  <Icon name="play" fill size={14} /> Watch live
                </button>
                <button type="button" className="btn" onClick={() => startWatchPartyFromStream(featured)}>
                  <Icon name="party" size={16} /> Start watch party
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="sech">
          <h2>Live channels</h2>
          <span className="sub">sorted by viewers</span>
          <div className="sp" />
          <div className="pills">
            {CATS.map((c) => (
              <button
                key={c || "all"}
                type="button"
                className={"pill" + (category === c ? " on" : "")}
                onClick={() => setCategory(c)}
              >
                {c || "All"}
              </button>
            ))}
          </div>
        </div>

        <div className="streams" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20, marginBottom: 26 }}>
          {channels.map((s: any) => (
            <div key={s.id} className="stream" onClick={() => navigate(`/live/${s.id}`)}>
              <figure className="mon">
                <div className="bz">
                  <div className="scr">
                    <span className="lv">Live</span>
                    {s.codePreview ? (
                      <div className="code sm">
                        <div className="bar">
                          <span className="tab on">{s.codeTab || "term"}</span>
                        </div>
                        <div className="body">
                          <CodeBlock code={s.codePreview} tab={s.codeTab} />
                        </div>
                        <div className="pip" style={{ width: 64, height: 42 }}>
                          <img src={`/assets/people/${s.host.avatar}.jpg`} alt="" />
                        </div>
                      </div>
                    ) : (
                      <img className="ph" src={`/assets/people/${s.host.avatar}.jpg`} alt="" />
                    )}
                    <span className="vw">{s.viewerCount} watching</span>
                  </div>
                  <figcaption className="chin">
                    <i className="led" />
                    <span className="nm">{s.host.displayName}</span>
                    {s.host.setup?.project?.tileLabel && (
                      <span className="rt">
                        <span>{s.host.setup.project.tileLabel}</span>
                      </span>
                    )}
                  </figcaption>
                </div>
              </figure>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
                <Avatar avatar={s.host.avatar} size={28} />
                <div>
                  <b style={{ display: "block", fontSize: 14 }}>{s.title}</b>
                  <small style={{ color: "var(--ink-3)", fontSize: 12 }}>
                    {s.host.displayName} · {s.tags?.[0] || s.category}
                  </small>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="sech">
          <h2>Starting soon</h2>
          <span className="sub">today · your time</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 18 }}>
          {(data.scheduled || []).map((s: any) => (
            <div key={s.id} className="panel" style={{ display: "flex", alignItems: "center", gap: 12, borderTop: "1px solid var(--hair)", paddingTop: 14 }}>
              <Avatar avatar={s.host.avatar} size={32} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: "Geist Mono, monospace", fontSize: 11, color: "var(--ink-3)" }}>{s.scheduledLabel}</div>
                <b style={{ display: "block", fontSize: 14 }}>{s.title}</b>
                <small style={{ color: "var(--ink-3)", fontSize: 12 }}>
                  {s.host.displayName} · {s.category.toLowerCase()}
                </small>
              </div>
              <button
                type="button"
                className={"btn" + (s.reminded ? " primary" : "")}
                onClick={() => toggleRemind(s.id)}
              >
                <Icon name={s.reminded ? "check" : "bell"} size={14} />
                {s.reminded ? "Set" : "Remind"}
              </button>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
