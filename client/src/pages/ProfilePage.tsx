import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { AppShell } from "../components/Shell";
import { api, formatMinutes } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Avatar, BrandIcon, Icon, MonitorTile } from "../lib/icons";

const VIS_CYCLE: Array<"everyone" | "rooms" | "only_me"> = ["everyone", "rooms", "only_me"];
const VIS_LABEL: Record<string, string> = { everyone: "everyone", rooms: "rooms", only_me: "only me" };

export function ProfilePage() {
  const { username } = useParams();
  const { user: currentUser, refreshUser, showToast } = useAuth();
  const isOwn = !username || username === currentUser?.username;

  const [previewAs, setPreviewAs] = useState<"self" | "rooms" | "everyone">("self");
  const [data, setData] = useState<any>(null);

  // Modals
  const [addKind, setAddKind] = useState<"agent" | "skill" | "stack" | null>(null);
  const [itemName, setItemName] = useState("");
  const [itemSub, setItemSub] = useState("");
  const [itemIcon, setItemIcon] = useState("cursor");
  const [itemMeta, setItemMeta] = useState("daily");
  const [itemVis, setItemVis] = useState<"everyone" | "rooms" | "only_me">("everyone");

  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [pName, setPName] = useState("");
  const [pBio, setPBio] = useState("");

  const [editProjectOpen, setEditProjectOpen] = useState(false);
  const [projTitle, setProjTitle] = useState("");
  const [projDesc, setProjDesc] = useState("");
  const [projTile, setProjTile] = useState("");
  const [projVis, setProjVis] = useState<"everyone" | "rooms" | "only_me">("rooms");

  const load = useCallback(() => {
    const url = isOwn
      ? previewAs === "self"
        ? "/api/profile/me"
        : `/api/profile/me?as=${previewAs}`
      : `/api/profile/${username}`;
    api(url)
      .then((d) => {
        setData(d);
        if (isOwn && previewAs === "self") {
          setPName(d.user.displayName);
          setPBio(d.user.bio);
          if (d.setup.project) {
            setProjTitle(d.setup.project.title);
            setProjDesc(d.setup.project.description);
            setProjTile(d.setup.project.tileLabel);
            setProjVis(d.setup.project.visibility);
          }
        }
      })
      .catch(() => {});
  }, [isOwn, username, previewAs]);

  useEffect(() => {
    load();
  }, [load]);

  const cycleVis = async (item: any) => {
    if (!isOwn || previewAs !== "self") return;
    const next = VIS_CYCLE[(VIS_CYCLE.indexOf(item.visibility) + 1) % VIS_CYCLE.length];
    await api(`/api/profile/setup/${item.id}`, { method: "PATCH", body: JSON.stringify({ visibility: next }) });
    showToast(`${item.name} visibility → ${VIS_LABEL[next]}`);
    load();
  };

  const deleteItem = async (id: string) => {
    await api(`/api/profile/setup/${id}`, { method: "DELETE" });
    load();
  };

  const onAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addKind) return;
    await api("/api/profile/setup", {
      method: "POST",
      body: JSON.stringify({
        kind: addKind,
        name: itemName,
        subtitle: itemSub,
        icon: itemIcon,
        meta: itemMeta,
        visibility: itemVis,
      }),
    });
    setAddKind(null);
    setItemName("");
    setItemSub("");
    showToast("Added to your setup");
    load();
  };

  const onSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/api/profile/me", { method: "PATCH", body: JSON.stringify({ displayName: pName, bio: pBio }) });
    await refreshUser();
    setEditProfileOpen(false);
    showToast("Profile updated");
    load();
  };

  const onSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/api/profile/project", {
      method: "PUT",
      body: JSON.stringify({
        title: projTitle,
        description: projDesc,
        tileLabel: projTile,
        visibility: projVis,
        progressPct: data?.setup?.project?.progressPct ?? 50,
        tasksDone: data?.setup?.project?.tasksDone ?? 5,
        tasksTotal: data?.setup?.project?.tasksTotal ?? 10,
        dueLabel: data?.setup?.project?.dueLabel || "this week",
        tags: data?.setup?.project?.tags || [],
      }),
    });
    setEditProjectOpen(false);
    showToast("Project saved");
    load();
  };

  const u = data?.user;
  const setup = data?.setup;
  const stats = data?.stats;

  return (
    <AppShell nav="profile">
      <div className="main">
        <div className="top">
          <h1>Profile &amp; setup</h1>
          <span className="sub">what you share is opt-in, item by item</span>
          <div className="sp" />
          {isOwn && (
            <button
              type="button"
              className={"btn" + (previewAs !== "self" ? " primary" : "")}
              onClick={() => setPreviewAs((p) => (p === "self" ? "everyone" : p === "everyone" ? "rooms" : "self"))}
            >
              <Icon name="eye" size={15} />
              {previewAs === "self"
                ? "Preview as others see"
                : `Viewing as: ${previewAs} (click to cycle)`}
            </button>
          )}
        </div>

        {u && (
          <div className="panel ph" style={{ borderBottom: "1px solid var(--hair)" }}>
            <Avatar avatar={u.avatar} size={64} />
            <div className="tx">
              <h2>{u.displayName}</h2>
              <div className="h">
                @{u.username} · joined {u.joinedLabel} · {u.tagLabel}
              </div>
              <div className="bio">{u.bio || "No bio yet."}</div>
            </div>
            <div className="stats">
              <div>
                <b>{stats?.totalHours ?? 0}h</b>
                <span>focused</span>
              </div>
              <div>
                <b>{stats?.streakDays ?? 0}</b>
                <span>day streak</span>
              </div>
              <div>
                <b>{stats?.totalSessions ?? 0}</b>
                <span>sessions</span>
              </div>
            </div>
            {isOwn && (
              <button type="button" className="btn" onClick={() => setEditProfileOpen(true)}>
                Edit profile
              </button>
            )}
          </div>
        )}

        <div className="cols">
          <div>
            {/* Agents */}
            <div className="panel blk">
              <div className="hd">
                <span className="qtheme-lbl">AGENTS · {setup?.agents?.length ?? 0}</span>
                <div className="sp" />
                {isOwn && previewAs === "self" && (
                  <button
                    type="button"
                    style={{ color: "var(--accent)", fontSize: 13 }}
                    onClick={() => { setAddKind("agent"); setItemIcon("cursor"); setItemMeta("daily"); }}
                  >
                    + Add agent
                  </button>
                )}
              </div>
              {(setup?.agents || []).map((a: any) => (
                <div
                  key={a.id}
                  style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 0", borderTop: "1px solid var(--hair)" }}
                >
                  <BrandIcon name={a.icon} />
                  <div style={{ flex: 1 }}>
                    <b style={{ display: "block", fontSize: 14 }}>{a.name}</b>
                    <small style={{ color: "var(--ink-3)", fontSize: 12 }}>{a.subtitle}</small>
                  </div>
                  <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 11.5, color: "var(--ink-3)" }}>{a.meta}</span>
                  <button
                    type="button"
                    className={"btn vis"}
                    style={{ height: 28, padding: "0 10px", fontSize: 11.5, borderColor: a.visibility === "everyone" ? "var(--accent)" : undefined }}
                    onClick={() => cycleVis(a)}
                  >
                    <Icon name={a.visibility === "everyone" ? "globe" : a.visibility === "rooms" ? "users" : "lock"} size={13} />
                    {VIS_LABEL[a.visibility]}
                  </button>
                  {isOwn && previewAs === "self" && (
                    <button type="button" onClick={() => deleteItem(a.id)} style={{ color: "var(--ink-3)", fontSize: 12 }}>
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Skills */}
            <div className="panel blk" style={{ borderTop: "1px solid var(--hair)", paddingTop: 18 }}>
              <div className="hd">
                <span className="qtheme-lbl">SKILLS &amp; WORKFLOWS · {setup?.skills?.length ?? 0}</span>
                <div className="sp" />
                {isOwn && previewAs === "self" && (
                  <button
                    type="button"
                    style={{ color: "var(--accent)", fontSize: 13 }}
                    onClick={() => { setAddKind("skill"); setItemIcon("/sk"); setItemMeta("weekly"); }}
                  >
                    + Add skill
                  </button>
                )}
              </div>
              {(setup?.skills || []).map((s: any) => (
                <div
                  key={s.id}
                  style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 0", borderTop: "1px solid var(--hair)" }}
                >
                  <span className="tag" style={{ fontFamily: "Geist Mono, monospace" }}>{s.icon || "/"}</span>
                  <div style={{ flex: 1 }}>
                    <b style={{ display: "block", fontSize: 14 }}>{s.name}</b>
                    <small style={{ color: "var(--ink-3)", fontSize: 12 }}>{s.subtitle}</small>
                  </div>
                  <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 11.5, color: "var(--ink-3)" }}>{s.meta}</span>
                  <button
                    type="button"
                    className="btn vis"
                    style={{ height: 28, padding: "0 10px", fontSize: 11.5 }}
                    onClick={() => cycleVis(s)}
                  >
                    <Icon name={s.visibility === "everyone" ? "globe" : s.visibility === "rooms" ? "users" : "lock"} size={13} />
                    {VIS_LABEL[s.visibility]}
                  </button>
                  {isOwn && previewAs === "self" && (
                    <button type="button" onClick={() => deleteItem(s.id)} style={{ color: "var(--ink-3)", fontSize: 12 }}>
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Stack */}
            <div className="panel blk" style={{ borderTop: "1px solid var(--hair)", paddingTop: 18 }}>
              <div className="hd">
                <span className="qtheme-lbl">STACK · {setup?.stack?.length ?? 0}</span>
                <div className="sp" />
                {isOwn && previewAs === "self" && (
                  <button
                    type="button"
                    style={{ color: "var(--accent)", fontSize: 13 }}
                    onClick={() => { setAddKind("stack"); setItemIcon("react"); setItemMeta(""); }}
                  >
                    + Add stack
                  </button>
                )}
              </div>
              <div className="stack-list" style={{ marginTop: 6, display: "flex", flexDirection: "column" }}>
                {(setup?.stack || []).map((st: any) => (
                  <div
                    key={st.id}
                    className="stack-row"
                    style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderTop: "1px solid var(--hair)", fontSize: 13 }}
                  >
                    <span className="chip" style={{ minWidth: 130 }}>
                      <BrandIcon name={st.icon} /> {st.name}
                    </span>
                    <div className="sp" style={{ flex: 1 }} />
                    {isOwn && previewAs === "self" ? (
                      <button
                        type="button"
                        className="btn stack-vis"
                        data-testid={`stack-vis-${st.id}`}
                        aria-label={`Change visibility of ${st.name}`}
                        title="Click to change who can see this"
                        style={{
                          height: 28,
                          padding: "0 10px",
                          fontSize: 11.5,
                          borderColor: st.visibility === "everyone" ? "var(--accent)" : undefined,
                        }}
                        onClick={() => cycleVis(st)}
                      >
                        <Icon name={st.visibility === "everyone" ? "globe" : st.visibility === "rooms" ? "users" : "lock"} size={13} />
                        {VIS_LABEL[st.visibility]}
                      </button>
                    ) : (
                      <span style={{ fontSize: 11.5, color: "var(--ink-3)", display: "inline-flex", gap: 5, alignItems: "center" }}>
                        <Icon name={st.visibility === "everyone" ? "globe" : st.visibility === "rooms" ? "users" : "lock"} size={13} />
                        {VIS_LABEL[st.visibility]}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Recent activity */}
            <div className="panel blk" style={{ borderTop: "1px solid var(--hair)", paddingTop: 18 }}>
              <div className="hd">
                <span className="qtheme-lbl">RECENT ACTIVITY</span>
              </div>
              {(stats?.recentActivity || []).slice(0, 4).map((a: any) => (
                <div key={a.id} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderTop: "1px solid var(--hair)", fontSize: 13 }}>
                  <span>
                    Focused {formatMinutes(a.duration_minutes)} in <b>{a.room_name}</b>
                  </span>
                  <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 11.5, color: "var(--ink-3)" }}>
                    {new Date(a.ended_at).toLocaleDateString("en-US", { month: "short", day: "numeric" }).toLowerCase()}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Right column: Current project, How your tile looks, Frequent rooms */}
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div className="panel">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                <span className="qtheme-lbl">CURRENT PROJECT</span>
                {isOwn && previewAs === "self" && (
                  <button type="button" className="btn" style={{ height: 26, padding: "0 9px", fontSize: 11.5 }} onClick={() => setEditProjectOpen(true)}>
                    Edit · {VIS_LABEL[setup?.project?.visibility || "rooms"]}
                  </button>
                )}
              </div>
              {setup?.project ? (
                <>
                  <h3 style={{ fontFamily: "Fraunces, serif", fontWeight: 500, fontSize: 20 }}>{setup.project.title}</h3>
                  <p style={{ fontSize: 13.5, color: "var(--ink-2)", marginTop: 6 }}>{setup.project.description}</p>
                  <div style={{ height: 4, background: "var(--surface-3)", borderRadius: 99, margin: "12px 0 6px", overflow: "hidden" }}>
                    <div style={{ width: `${setup.project.progressPct}%`, height: "100%", background: "var(--accent)" }} />
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "Geist Mono, monospace", fontSize: 11, color: "var(--ink-3)" }}>
                    <span>{setup.project.progressPct}% · {setup.project.tasksDone} of {setup.project.tasksTotal} tasks</span>
                    <span>{setup.project.dueLabel}</span>
                  </div>
                </>
              ) : (
                <p style={{ fontSize: 13, color: "var(--ink-3)" }}>Hidden or no current project shared.</p>
              )}
            </div>

            {u && (
              <div className="panel" style={{ borderTop: "1px solid var(--hair)", paddingTop: 16 }}>
                <div className="qtheme-lbl" style={{ marginBottom: 12 }}>HOW YOUR TILE LOOKS</div>
                <div style={{ maxWidth: 230, margin: "0 auto" }}>
                  <MonitorTile
                    name={u.displayName}
                    avatar={u.avatar}
                    isYou={isOwn}
                    agentIcon={setup?.agents?.[0]?.icon || null}
                    projectLabel={setup?.project?.tileLabel || null}
                  />
                </div>
                <p style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 12 }}>
                  Rooms show your agent and project on your tile only when you share them with rooms.
                </p>
              </div>
            )}

            <div className="panel" style={{ borderTop: "1px solid var(--hair)", paddingTop: 16 }}>
              <div className="qtheme-lbl" style={{ marginBottom: 10 }}>ROOMS YOU FREQUENT</div>
              {(stats?.frequentRooms || []).map((r: any) => (
                <div key={r.name} style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderTop: "1px solid var(--hair)", fontSize: 13 }}>
                  <b>{r.name}</b>
                  <span style={{ fontFamily: "Geist Mono, monospace", fontSize: 11.5, color: "var(--ink-3)" }}>
                    {r.sessions} sessions
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {addKind && (
        <div className="modal-backdrop" onClick={() => setAddKind(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>Add {addKind}</h2>
            <form onSubmit={onAddItem}>
              <div className="field">
                <label>Name</label>
                <input required placeholder={addKind === "agent" ? "Cursor" : addKind === "skill" ? "PR review" : "TypeScript"} value={itemName} onChange={(e) => setItemName(e.target.value)} />
              </div>
              {addKind !== "stack" && (
                <div className="field">
                  <label>Description</label>
                  <input placeholder="How you use it" value={itemSub} onChange={(e) => setItemSub(e.target.value)} />
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="field">
                  <label>Icon slug / badge</label>
                  <input value={itemIcon} onChange={(e) => setItemIcon(e.target.value)} />
                </div>
                <div className="field">
                  <label>Visibility</label>
                  <select value={itemVis} onChange={(e) => setItemVis(e.target.value as any)}>
                    <option value="everyone">Everyone</option>
                    <option value="rooms">Rooms only</option>
                    <option value="only_me">Only me</option>
                  </select>
                </div>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn" onClick={() => setAddKind(null)}>Cancel</button>
                <button type="submit" className="btn primary">Add</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editProfileOpen && (
        <div className="modal-backdrop" onClick={() => setEditProfileOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>Edit profile</h2>
            <form onSubmit={onSaveProfile}>
              <div className="field">
                <label>Display name</label>
                <input required value={pName} onChange={(e) => setPName(e.target.value)} />
              </div>
              <div className="field">
                <label>Bio</label>
                <textarea rows={3} value={pBio} onChange={(e) => setPBio(e.target.value)} />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn" onClick={() => setEditProfileOpen(false)}>Cancel</button>
                <button type="submit" className="btn primary">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editProjectOpen && (
        <div className="modal-backdrop" onClick={() => setEditProjectOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>Current project</h2>
            <form onSubmit={onSaveProject}>
              <div className="field">
                <label>Project title</label>
                <input required value={projTitle} onChange={(e) => setProjTitle(e.target.value)} />
              </div>
              <div className="field">
                <label>Description</label>
                <textarea rows={2} value={projDesc} onChange={(e) => setProjDesc(e.target.value)} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="field">
                  <label>Short tile label</label>
                  <input value={projTile} onChange={(e) => setProjTile(e.target.value)} placeholder="onboarding" />
                </div>
                <div className="field">
                  <label>Visibility</label>
                  <select value={projVis} onChange={(e) => setProjVis(e.target.value as any)}>
                    <option value="everyone">Everyone</option>
                    <option value="rooms">Rooms only</option>
                    <option value="only_me">Only me</option>
                  </select>
                </div>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn" onClick={() => setEditProjectOpen(false)}>Cancel</button>
                <button type="submit" className="btn primary">Save project</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
