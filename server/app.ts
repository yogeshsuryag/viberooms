import express from "express";
import cookieParser from "cookie-parser";
import path from "node:path";
import fs from "node:fs";
import { getDb } from "./db/client.js";
import { runMigrations } from "./db/migrations.js";
import { seedDatabase } from "./db/seed.js";
import { attachAuth } from "./lib/auth.js";
import authRoutes from "./routes/auth.js";
import profileRoutes from "./routes/profile.js";
import roomsRoutes from "./routes/rooms.js";
import tasksAndSessionsRoutes from "./routes/tasksAndSessions.js";
import leaderboardRoutes from "./routes/leaderboard.js";
import streamsRoutes from "./routes/streams.js";
import partiesRoutes from "./routes/parties.js";

export function createApp(opts?: { autoSeed?: boolean }) {
  const db = getDb();
  runMigrations(db);
  if (opts?.autoSeed !== false) {
    seedDatabase(false);
  }

  const app = express();
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  app.use(attachAuth);

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, name: "viberooms", version: "0.4.0" });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api", profileRoutes);
  app.use("/api", roomsRoutes);
  app.use("/api", tasksAndSessionsRoutes);
  app.use("/api", leaderboardRoutes);
  app.use("/api", streamsRoutes);
  app.use("/api", partiesRoutes);

  // Serve production client build if present
  const clientDist = path.resolve(process.cwd(), "dist", "client");
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api") || req.path.startsWith("/ws")) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, "index.html"));
    });
  }

  return app;
}
