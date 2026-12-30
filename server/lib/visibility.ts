import { getDb, toPlain, toPlainList } from "../db/client.js";
import { hub } from "../ws/hub.js";

export type Visibility = "everyone" | "rooms" | "only_me";
export type ViewContext = "self" | "rooms" | "everyone";

export function canSee(vis: string, ctx: ViewContext): boolean {
  if (ctx === "self") return true;
  if (ctx === "rooms") return vis === "everyone" || vis === "rooms";
  return vis === "everyone";
}

export interface SetupItemRow {
  id: string;
  user_id: string;
  kind: "agent" | "skill" | "stack";
  name: string;
  subtitle: string;
  icon: string;
  meta: string;
  visibility: Visibility;
  sort_order: number;
}

export interface ProjectRow {
  id: string;
  user_id: string;
  title: string;
  description: string;
  progress_pct: number;
  tasks_done: number;
  tasks_total: number;
  due_label: string;
  tags_json: string;
  repo_url: string;
  tile_label: string;
  visibility: Visibility;
}

export function getUserSetupForViewer(targetUserId: string, viewerUserId: string | null, requestedCtx: ViewContext = "everyone") {
  const db = getDb();
  const effectiveCtx: ViewContext = targetUserId === viewerUserId ? requestedCtx : (requestedCtx === "self" ? "everyone" : requestedCtx);

  const items = toPlainList<SetupItemRow>(
    db.prepare("SELECT * FROM user_setup_items WHERE user_id = ? ORDER BY sort_order ASC, created_at ASC").all(targetUserId)
  ).filter((item) => canSee(item.visibility, effectiveCtx));

  const projRow = db.prepare("SELECT * FROM user_projects WHERE user_id = ?").get(targetUserId);
  const rawProj = projRow ? toPlain<ProjectRow>(projRow) : null;
  const project = rawProj && canSee(rawProj.visibility, effectiveCtx)
    ? {
        id: rawProj.id,
        title: rawProj.title,
        description: rawProj.description,
        progressPct: rawProj.progress_pct,
        tasksDone: rawProj.tasks_done,
        tasksTotal: rawProj.tasks_total,
        dueLabel: rawProj.due_label,
        tags: JSON.parse(rawProj.tags_json || "[]") as string[],
        repoUrl: rawProj.repo_url,
        tileLabel: rawProj.tile_label,
        visibility: rawProj.visibility,
      }
    : null;

  const mapItem = (i: SetupItemRow) => ({
    id: i.id,
    kind: i.kind,
    name: i.name,
    subtitle: i.subtitle,
    icon: i.icon,
    meta: i.meta,
    visibility: i.visibility,
  });

  return {
    agents: items.filter((i) => i.kind === "agent").map(mapItem),
    skills: items.filter((i) => i.kind === "skill").map(mapItem),
    stack: items.filter((i) => i.kind === "stack").map(mapItem),
    project,
  };
}

export function getTileBadgeForRoom(targetUserId: string, viewerUserId: string | null, showSetupOnTile: boolean) {
  if (!showSetupOnTile && targetUserId !== viewerUserId) {
    return { agentIcon: null, projectLabel: null };
  }
  const ctx: ViewContext = targetUserId === viewerUserId ? "self" : "rooms";
  const setup = getUserSetupForViewer(targetUserId, viewerUserId, ctx);
  if (!showSetupOnTile) {
    return { agentIcon: null, projectLabel: null };
  }
  return {
    agentIcon: setup.agents[0]?.icon ?? null,
    projectLabel: setup.project?.tileLabel || null,
  };
}

/**
 * Whether two users share a study room: both connected to the same room channel right now,
 * or the viewer is live in a room where the target sits as a participant (or vice versa).
 */
export function sharesStudyRoom(viewerId: string, targetId: string): boolean {
  if (viewerId === targetId) return true;
  if (hub.usersShareLiveRoom(viewerId, targetId)) return true;
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT r.slug FROM room_demo_participants a
       JOIN room_demo_participants b ON a.room_id = b.room_id
       JOIN rooms r ON r.id = a.room_id
       WHERE a.user_id = ? AND b.user_id = ? LIMIT 1`
    )
    .get(viewerId, targetId);
  if (rows) return true;
  // Viewer is live in a room that has the target as a demo participant.
  const targetRooms = db
    .prepare(`SELECT DISTINCT r.slug FROM room_demo_participants p JOIN rooms r ON r.id = p.room_id WHERE p.user_id = ?`)
    .all(targetId) as { slug: string }[];
  for (const r of targetRooms) {
    if (hub.getChannelPeers(`room:${r.slug}`).some((p) => p.userId === viewerId)) return true;
  }
  const viewerRooms = db
    .prepare(`SELECT DISTINCT r.slug FROM room_demo_participants p JOIN rooms r ON r.id = p.room_id WHERE p.user_id = ?`)
    .all(viewerId) as { slug: string }[];
  for (const r of viewerRooms) {
    if (hub.getChannelPeers(`room:${r.slug}`).some((p) => p.userId === targetId)) return true;
  }
  return false;
}
