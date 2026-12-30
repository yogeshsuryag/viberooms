import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { closeDb } from "../server/db/client.js";
import { createApp } from "../server/app.js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "viberooms-test-"));
const testDbPath = path.join(tmpDir, "test.db");

let app: ReturnType<typeof createApp>;

beforeAll(() => {
  process.env.VIBEROOMS_DB_PATH = testDbPath;
  app = createApp({ autoSeed: true });
});

afterAll(() => {
  closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("viberooms core API", () => {
  it("health endpoint works", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("blocks unauthenticated access to private routes", async () => {
    const res = await request(app).get("/api/rooms");
    expect(res.status).toBe(401);
    const lb = await request(app).get("/api/leaderboard");
    expect(lb.status).toBe(401);
  });

  it("supports signup, login, me, and logout with hashed passwords", async () => {
    const agent = request.agent(app);
    const su = await agent.post("/api/auth/signup").send({
      username: "alexdev",
      email: "alex@viberooms.dev",
      password: "supersecretpassword",
      displayName: "Alex D.",
    });
    expect(su.status).toBe(201);
    expect(su.body.user.username).toBe("alexdev");
    expect(su.body.user.apiToken).toMatch(/^viberooms_tok_/);

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.username).toBe("alexdev");

    await agent.post("/api/auth/logout");
    const afterLogout = await agent.get("/api/auth/me");
    expect(afterLogout.body.user).toBeNull();

    const badLogin = await agent.post("/api/auth/login").send({
      identifier: "alexdev",
      password: "wrongpassword",
    });
    expect(badLogin.status).toBe(401);

    const goodLogin = await agent.post("/api/auth/login").send({
      identifier: "alex@viberooms.dev",
      password: "supersecretpassword",
    });
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.body.user.username).toBe("alexdev");
  });

  it("enforces opt-in setup visibility (everyone / rooms / only_me) on the server", async () => {
    const mira = request.agent(app);
    await mira.post("/api/auth/login").send({ identifier: "mira", password: "viberooms1234" });

    // Mira sees all 3 of her agents (Cursor=everyone, Claude Code=rooms, Codex=only_me)
    const selfRes = await mira.get("/api/profile/me");
    expect(selfRes.status).toBe(200);
    expect(selfRes.body.setup.agents.map((a: any) => a.name)).toEqual(["Cursor", "Claude Code", "Codex"]);

    // Preview as everyone should ONLY return Cursor
    const prevEveryone = await mira.get("/api/profile/me?as=everyone");
    expect(prevEveryone.body.setup.agents.map((a: any) => a.name)).toEqual(["Cursor"]);

    // Another user viewing Mira's public profile gets ONLY everyone items
    const alex = request.agent(app);
    await alex.post("/api/auth/login").send({ identifier: "alexdev", password: "supersecretpassword" });
    const otherPublic = await alex.get("/api/profile/mira");
    expect(otherPublic.status).toBe(200);
    expect(otherPublic.body.setup.agents.map((a: any) => a.name)).toEqual(["Cursor"]);
    expect(otherPublic.body.setup.project).toBeNull(); // Mira's project is 'rooms'

    // Asking for the rooms context without sharing a study room with Mira does not reveal rooms-only items
    const otherRooms = await alex.get("/api/profile/mira?context=rooms");
    expect(otherRooms.body.setup.agents.map((a: any) => a.name)).toEqual(["Cursor"]);
    expect(otherRooms.body.setup.project).toBeNull();

    // Priya sits in Slow evenings as a participant; once she is live in that room with... (rooms context
    // is granted only when both are connected to / present in the same room)
    const priya = request.agent(app);
    await priya.post("/api/auth/login").send({ identifier: "priya", password: "viberooms1234" });
    const priyaSeesMira = await priya.get("/api/profile/mira?context=rooms");
    expect(priyaSeesMira.body.setup.agents.map((a: any) => a.name)).not.toContain("Codex");

    // Alex cannot delete Mira's setup item
    const miraAgentId = selfRes.body.setup.agents[0].id;
    const delAttempt = await alex.delete(`/api/profile/setup/${miraAgentId}`);
    expect(delAttempt.status).toBe(403);
  });

  it("supports room creation, timer control, chat, and 1:1 rooms", async () => {
    const mira = request.agent(app);
    await mira.post("/api/auth/login").send({ identifier: "mira", password: "viberooms1234" });

    const created = await mira.post("/api/rooms").send({
      name: "Midnight Rust Sprint",
      category: "one_on_one",
      focusMinutes: 30,
      breakMinutes: 5,
      isOneOnOne: true,
    });
    expect(created.status).toBe(201);
    const slug = created.body.slug;

    const detail = await mira.get(`/api/rooms/${slug}`);
    expect(detail.status).toBe(200);
    expect(detail.body.room.isOneOnOne).toBe(true);
    expect(detail.body.room.maxParticipants).toBe(2);

    const paused = await mira.post(`/api/rooms/${slug}/timer`).send({ action: "pause" });
    expect(paused.status).toBe(200);
    expect(paused.body.timer.status).toBe("paused");

    const msg = await mira.post(`/api/rooms/${slug}/messages`).send({ body: "hello room" });
    expect(msg.status).toBe(201);
    expect(msg.body.message.body).toBe("hello room");
  });

  it("enforces leaderboard opt-in and supports Bearer API token reporting", async () => {
    const mira = request.agent(app);
    const login = await mira.post("/api/auth/login").send({ identifier: "mira", password: "viberooms1234" });
    const apiToken = login.body.user.apiToken;

    // Report tokens via Bearer API token (no cookies)
    const rep = await request(app)
      .post("/api/tokens/report")
      .set("Authorization", `Bearer ${apiToken}`)
      .send({ tokens: 2_500_000, agent: "cursor", project: "viberooms" });
    expect(rep.status).toBe(201);
    expect(rep.body.source).toBe("api");

    // Invalid token fails
    const badRep = await request(app)
      .post("/api/tokens/report")
      .set("Authorization", "Bearer invalid_tok")
      .send({ tokens: 1000 });
    expect(badRep.status).toBe(401);

    // Opt out of leaderboard -> disappears from rankings
    await mira.patch("/api/settings").send({ leaderboardOptIn: false });
    const lbOut = await mira.get("/api/leaderboard?metric=tokens&range=week");
    expect(lbOut.body.optedIn).toBe(false);
    expect(lbOut.body.rows.some((r: any) => r.username === "mira")).toBe(false);

    // Opt back in -> appears in rankings
    await mira.patch("/api/settings").send({ leaderboardOptIn: true });
    const lbIn = await mira.get("/api/leaderboard?metric=tokens&range=week");
    expect(lbIn.body.optedIn).toBe(true);
    expect(lbIn.body.rows.some((r: any) => r.username === "mira")).toBe(true);
  });

  it("enforces host-only playback on watch parties and allows queue voting", async () => {
    const mira = request.agent(app);
    await mira.post("/api/auth/login").send({ identifier: "mira", password: "viberooms1234" });

    // Priya hosts agents-talk, so Mira gets 403 on playback control
    const forbidden = await mira.post("/api/parties/agents-talk/playback").send({ playbackState: "paused" });
    expect(forbidden.status).toBe(403);

    // Mira can vote on queue item
    const vote = await mira.post("/api/parties/agents-talk/queue/pq_1/vote");
    expect(vote.status).toBe(200);
    expect(vote.body.votes).toBeGreaterThanOrEqual(4);

    // Priya can control playback
    const priya = request.agent(app);
    await priya.post("/api/auth/login").send({ identifier: "priya", password: "viberooms1234" });
    const ok = await priya.post("/api/parties/agents-talk/playback").send({ playbackState: "paused", positionSec: 900 });
    expect(ok.status).toBe(200);
    expect(ok.body.playback.playbackState).toBe("paused");
  });

  it("persists theme settings and focus sessions", async () => {
    const mira = request.agent(app);
    await mira.post("/api/auth/login").send({ identifier: "mira", password: "viberooms1234" });

    const th = await mira.patch("/api/settings").send({ theme: "sage" });
    expect(th.status).toBe(200);
    expect(th.body.user.theme).toBe("sage");

    const sess = await mira.post("/api/sessions").send({
      roomName: "Slow evenings",
      taskTitle: "Write tests",
      durationMinutes: 25,
      rounds: 1,
    });
    expect(sess.status).toBe(201);

    const stats = await mira.get("/api/sessions");
    expect(stats.status).toBe(200);
    expect(stats.body.todayMinutes).toBeGreaterThanOrEqual(155);
  });
});
