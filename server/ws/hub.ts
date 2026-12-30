import type { Server as HttpServer } from "node:http";
import crypto from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import { getDb } from "../db/client.js";
import { AuthUser, getUserBySessionId, SESSION_COOKIE } from "../lib/auth.js";

export interface PeerState {
  peerId: string;
  userId: string;
  username: string;
  displayName: string;
  avatar: string;
  muted: boolean;
  videoOn: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  isHost?: boolean;
}

interface ClientConn {
  ws: WebSocket;
  peerId: string;
  user: AuthUser;
  channel: string | null; // "room:<slug>" | "stream:<id>" | "party:<slug>"
  state: PeerState;
}

class RealtimeHub {
  private clients = new Map<string, ClientConn>();
  private channels = new Map<string, Set<string>>();

  attach(server: HttpServer) {
    const wss = new WebSocketServer({ server, path: "/ws" });
    wss.on("connection", (ws, req) => {
      const cookies = parseCookies(req.headers.cookie || "");
      const user = getUserBySessionId(cookies[SESSION_COOKIE]);
      if (!user) {
        ws.close(4001, "Unauthorized");
        return;
      }

      const peerId = crypto.randomUUID().slice(0, 12);
      const conn: ClientConn = {
        ws,
        peerId,
        user,
        channel: null,
        state: {
          peerId,
          userId: user.id,
          username: user.username,
          displayName: user.display_name,
          avatar: user.avatar,
          muted: false,
          videoOn: !user.join_cam_off,
          screenSharing: false,
          handRaised: false,
        },
      };
      this.clients.set(peerId, conn);
      this.send(ws, { type: "hello", peerId, userId: user.id });

      ws.on("message", (raw) => {
        try {
          const msg = JSON.parse(String(raw));
          this.handleMessage(conn, msg);
        } catch {
          // ignore malformed frames
        }
      });

      ws.on("close", () => {
        this.leaveChannel(conn);
        this.clients.delete(peerId);
      });
    });
  }

  private send(ws: WebSocket, payload: unknown) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  broadcast(channel: string, payload: unknown, excludePeerId?: string) {
    const set = this.channels.get(channel);
    if (!set) return;
    const raw = JSON.stringify(payload);
    for (const pid of set) {
      if (pid === excludePeerId) continue;
      const c = this.clients.get(pid);
      if (c && c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(raw);
      }
    }
  }

  getChannelPeers(channel: string): PeerState[] {
    const set = this.channels.get(channel);
    if (!set) return [];
    const list: PeerState[] = [];
    for (const pid of set) {
      const c = this.clients.get(pid);
      if (c) list.push(c.state);
    }
    return list;
  }

  getRoomLiveCount(slug: string): number {
    return this.channels.get(`room:${slug}`)?.size ?? 0;
  }

  /** Only the owner of a stream / watch party may claim the host role on that channel. */
  private isChannelOwner(channel: string, userId: string): boolean {
    const [kind, target] = channel.split(":");
    const db = getDb();
    if (kind === "stream") {
      const row = db.prepare("SELECT host_user_id FROM livestreams WHERE id = ?").get(target) as { host_user_id: string } | undefined;
      return row?.host_user_id === userId;
    }
    if (kind === "party") {
      const row = db.prepare("SELECT host_user_id FROM watch_parties WHERE slug = ?").get(target) as { host_user_id: string } | undefined;
      return row?.host_user_id === userId;
    }
    return false;
  }

  /** True when both users are connected to the same study room channel, or share a room as demo participants. */
  usersShareLiveRoom(a: string, b: string): boolean {
    for (const [ch, set] of this.channels) {
      if (!ch.startsWith("room:")) continue;
      let hasA = false;
      let hasB = false;
      for (const pid of set) {
        const c = this.clients.get(pid);
        if (c?.user.id === a) hasA = true;
        if (c?.user.id === b) hasB = true;
      }
      if (hasA && hasB) return true;
    }
    return false;
  }

  private leaveChannel(conn: ClientConn) {
    if (!conn.channel) return;
    const ch = conn.channel;
    const set = this.channels.get(ch);
    if (set) {
      set.delete(conn.peerId);
      if (set.size === 0) this.channels.delete(ch);
    }
    conn.channel = null;
    this.broadcast(ch, {
      type: "presence:leave",
      peerId: conn.peerId,
      userId: conn.user.id,
      peers: this.getChannelPeers(ch),
    });
  }

  private handleMessage(conn: ClientConn, msg: Record<string, any>) {
    switch (msg.type) {
      case "join": {
        const channel = String(msg.channel || "");
        if (!channel || !/^(room|stream|party):[a-zA-Z0-9_-]+$/.test(channel)) return;
        this.leaveChannel(conn);
        conn.channel = channel;
        conn.state.muted = Boolean(msg.muted);
        conn.state.videoOn = msg.videoOn !== undefined ? Boolean(msg.videoOn) : conn.state.videoOn;
        conn.state.isHost = Boolean(msg.isHost) && this.isChannelOwner(channel, conn.user.id);
        if (!this.channels.has(channel)) this.channels.set(channel, new Set());
        this.channels.get(channel)!.add(conn.peerId);

        const peers = this.getChannelPeers(channel);
        this.send(conn.ws, { type: "presence:sync", channel, peers });
        this.broadcast(channel, { type: "presence:join", peer: conn.state, peers }, conn.peerId);
        // A broadcaster (re)joining a stream: ask it to serve viewers that are already waiting.
        if (channel.startsWith("stream:") && conn.state.isHost) {
          for (const pid of this.channels.get(channel) || []) {
            const viewer = this.clients.get(pid);
            if (viewer && viewer.peerId !== conn.peerId && !viewer.state.isHost) {
              this.send(conn.ws, { type: "stream:watch", from: viewer.peerId, user: viewer.state });
            }
          }
        }
        break;
      }

      case "leave": {
        this.leaveChannel(conn);
        break;
      }

      case "state": {
        if (!conn.channel) return;
        if (typeof msg.muted === "boolean") conn.state.muted = msg.muted;
        if (typeof msg.videoOn === "boolean") conn.state.videoOn = msg.videoOn;
        if (typeof msg.screenSharing === "boolean") conn.state.screenSharing = msg.screenSharing;
        if (typeof msg.handRaised === "boolean") conn.state.handRaised = msg.handRaised;
        this.broadcast(conn.channel, {
          type: "presence:update",
          peer: conn.state,
          peers: this.getChannelPeers(conn.channel),
        });
        break;
      }

      case "chat": {
        if (!conn.channel) return;
        const body = String(msg.body || "").trim().slice(0, 600);
        if (!body) return;
        const [kind, target] = conn.channel.split(":");
        const db = getDb();
        const now = new Date().toISOString();
        const id = "m_" + crypto.randomUUID().slice(0, 8);

        if (kind === "room") {
          const room = db.prepare("SELECT id FROM rooms WHERE slug = ?").get(target) as { id: string } | undefined;
          if (room) {
            db.prepare("INSERT INTO room_messages (id, room_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)").run(id, room.id, conn.user.id, body, now);
          }
        } else if (kind === "stream") {
          db.prepare("INSERT INTO stream_messages (id, stream_id, user_id, body, is_system, created_at) VALUES (?, ?, ?, ?, 0, ?)").run(id, target, conn.user.id, body, now);
        } else if (kind === "party") {
          const party = db.prepare("SELECT id FROM watch_parties WHERE slug = ?").get(target) as { id: string } | undefined;
          if (party) {
            db.prepare("INSERT INTO party_messages (id, party_id, user_id, body, is_system, created_at) VALUES (?, ?, ?, ?, 0, ?)").run(id, party.id, conn.user.id, body, now);
          }
        }

        this.broadcast(conn.channel, {
          type: "chat:message",
          message: {
            id,
            userId: conn.user.id,
            username: conn.user.username,
            displayName: conn.user.display_name,
            avatar: conn.user.avatar,
            body,
            isSystem: false,
            createdAt: now,
          },
        });
        break;
      }

      case "party:react": {
        if (!conn.channel?.startsWith("party:")) return;
        const emoji = String(msg.emoji || "").slice(0, 8);
        if (!emoji) return;
        this.broadcast(conn.channel, {
          type: "party:reaction",
          emoji,
          displayName: conn.user.display_name,
        });
        break;
      }

      // WebRTC signaling (rooms mesh + livestream host-to-viewer)
      case "rtc:offer":
      case "rtc:answer":
      case "rtc:ice":
      case "stream:watch": {
        const targetPeerId = String(msg.to || "");
        if (msg.type === "stream:watch" && conn.channel?.startsWith("stream:")) {
          // Route to broadcaster (isHost) in this stream channel
          if (conn.state.isHost) return; // the host does not watch itself
          for (const pid of this.channels.get(conn.channel) || []) {
            const target = this.clients.get(pid);
            if (target && target.state.isHost && target.peerId !== conn.peerId) {
              this.send(target.ws, { type: "stream:watch", from: conn.peerId, user: conn.state });
            }
          }
          return;
        }
        const target = this.clients.get(targetPeerId);
        if (target && target.channel === conn.channel) {
          this.send(target.ws, {
            type: msg.type,
            from: conn.peerId,
            sdp: msg.sdp,
            candidate: msg.candidate,
          });
        }
        break;
      }
    }
  }
}

function parseCookies(header: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = decodeURIComponent(part.slice(idx + 1).trim());
    out[k] = v;
  }
  return out;
}

export const hub = new RealtimeHub();
