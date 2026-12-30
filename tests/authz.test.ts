import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { WebSocket } from "ws";
import { closeDb, getDb } from "../server/db/client.js";
import { createApp } from "../server/app.js";
import { hub } from "../server/ws/hub.js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "viberooms-authz-"));
let server: http.Server;
let port = 0;
let app: ReturnType<typeof createApp>;

async function loginCookie(identifier: string): Promise<string> {
  const res = await request(app).post("/api/auth/login").send({ identifier, password: "viberooms1234" });
  const raw = res.headers["set-cookie"] as unknown as string[];
  return raw.map((c) => c.split(";")[0]).join("; ");
}

function openWs(cookie: string): Promise<{ ws: WebSocket; messages: any[] }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: { cookie } });
    const messages: any[] = [];
    ws.on("message", (d) => messages.push(JSON.parse(String(d))));
    ws.on("open", () => resolve({ ws, messages }));
    ws.on("error", reject);
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  process.env.VIBEROOMS_DB_PATH = path.join(tmpDir, "authz.db");
  app = createApp({ autoSeed: true });
  server = http.createServer(app);
  hub.attach(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  port = (server.address() as any).port;
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("authorization", () => {
  it("rejects unauthenticated and forged websocket connections", async () => {
    const code = await new Promise<number>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      ws.on("close", (c) => resolve(c));
    });
    expect(code).toBe(4001);
  });

  it("only the stream host can end a stream", async () => {
    const mira = request.agent(app);
    await mira.post("/api/auth/login").send({ identifier: "mira", password: "viberooms1234" });
    const res = await mira.post("/api/streams/ls_luca/end");
    expect(res.status).toBe(403);
    const still = await mira.get("/api/streams/ls_luca");
    expect(still.body.stream.status).toBe("live");
  });

  it("a non-host cannot claim the livestream host role over websockets", async () => {
    const miraCookie = await loginCookie("mira");
    const lucaCookie = await loginCookie("luca");
    const impostor = await openWs(miraCookie);
    impostor.ws.send(JSON.stringify({ type: "join", channel: "stream:ls_luca", isHost: true }));
    await wait(150);
    const peers = hub.getChannelPeers("stream:ls_luca");
    expect(peers.find((p) => p.username === "mira")?.isHost).toBe(false);

    const host = await openWs(lucaCookie);
    host.ws.send(JSON.stringify({ type: "join", channel: "stream:ls_luca", isHost: true }));
    await wait(150);
    expect(hub.getChannelPeers("stream:ls_luca").find((p) => p.username === "luca")?.isHost).toBe(true);

    // Viewer's watch request reaches the real host, not the impostor
    const viewer = await openWs(await loginCookie("devp"));
    viewer.ws.send(JSON.stringify({ type: "join", channel: "stream:ls_luca", isHost: false }));
    viewer.ws.send(JSON.stringify({ type: "stream:watch" }));
    await wait(200);
    expect(host.messages.some((m) => m.type === "stream:watch")).toBe(true);
    expect(impostor.messages.some((m) => m.type === "stream:watch")).toBe(false);

    impostor.ws.close();
    host.ws.close();
    viewer.ws.close();
  });

  it("a guest cannot control another user's watch party playback", async () => {
    const mira = request.agent(app);
    await mira.post("/api/auth/login").send({ identifier: "mira", password: "viberooms1234" });
    const res = await mira.post("/api/parties/agents-talk/playback").send({ playbackState: "paused", positionSec: 5 });
    expect(res.status).toBe(403);
  });

  it("does not expose only_me items, and only shares rooms-visibility with people in the same room", async () => {
    const alex = request.agent(app);
    await alex.post("/api/auth/signup").send({
      username: "stranger1",
      email: "stranger1@viberooms.dev",
      password: "viberooms1234",
      displayName: "Stranger",
    });
    const pub = await alex.get("/api/profile/mira");
    const names = [...pub.body.setup.agents, ...pub.body.setup.skills, ...pub.body.setup.stack].map((i: any) => i.name);
    expect(names).not.toContain("Codex");
    expect(names).not.toContain("Deploy preview");

    // Asking for the rooms context without being in a room with Mira must not reveal rooms-only items
    const roomsCtx = await alex.get("/api/profile/mira?context=rooms");
    const roomNames = [...roomsCtx.body.setup.agents, ...roomsCtx.body.setup.skills].map((i: any) => i.name);
    expect(roomNames).not.toContain("Claude Code");
    expect(roomNames).not.toContain("Codex");
    expect(roomsCtx.body.setup.project).toBeNull();

    // Self preview as everyone still hides only_me
    const mira = request.agent(app);
    await mira.post("/api/auth/login").send({ identifier: "mira", password: "viberooms1234" });
    const self = await mira.get("/api/profile/mira?context=rooms");
    expect(self.body.setup.agents.map((a: any) => a.name)).toContain("Codex");
  });

  it("cannot modify another user's tasks or setup", async () => {
    const priya = request.agent(app);
    await priya.post("/api/auth/login").send({ identifier: "priya", password: "viberooms1234" });
    const t = await priya.patch("/api/tasks/t_1").send({ done: false });
    expect(t.status).toBe(403);
    const row = getDb().prepare("SELECT done FROM tasks WHERE id = 't_1'").get() as { done: number };
    expect(row.done).toBe(1);
  });

  it("rolls the room timer into the next phase when it reaches zero", async () => {
    const mira = request.agent(app);
    await mira.post("/api/auth/login").send({ identifier: "mira", password: "viberooms1234" });
    getDb()
      .prepare("UPDATE rooms SET timer_status='running', timer_phase='focus', timer_round=2, timer_remaining_sec=0, timer_updated_at=? WHERE slug='deep-work-no-chat'")
      .run(new Date(Date.now() - 5000).toISOString());
    const res = await mira.get("/api/rooms/deep-work-no-chat");
    expect(res.body.room.timer.phase).toBe("break");
    expect(res.body.room.timer.remainingSec).toBeGreaterThan(0);
  });
});
