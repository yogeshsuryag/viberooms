import crypto from "node:crypto";
import { getDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { hashPassword } from "../lib/auth.js";

function id(prefix: string, slug: string): string {
  return `${prefix}_${slug}`;
}

function daysAgoIso(daysAgo: number, hour = 19, min = 30): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, min, 0, 0);
  return d.toISOString();
}

export function seedDatabase(force = false): void {
  const db = getDb();
  runMigrations(db);

  const existing = db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number };
  if (existing.c > 0 && !force) {
    return;
  }

  const now = new Date().toISOString();
  const demoPass = hashPassword("viberooms1234");

  const demoUsers = [
    {
      id: "u_mira", username: "mira", email: "mira@viberooms.dev", display: "Mira K.", avatar: "p02",
      bio: "Building a small onboarding tool. Mostly Cursor + Claude Code, lots of tea.",
      joined: "oct 2026", tag: "night owl", theme: "dark", token: "viberooms_tok_mira_demo_2026",
      project: { title: "Onboarding flow for a recipe app", desc: "Three-step signup with Supabase auth, magic links and a friendly empty state.", pct: 64, done: 7, total: 11, due: "due fri", tags: ["next.js", "supabase"], repo: "https://github.com/mira/recipe-onboarding", tile: "onboarding", vis: "rooms" },
      agents: [
        { name: "Cursor", sub: "primary editor agent", icon: "cursor", meta: "daily", vis: "everyone" },
        { name: "Claude Code", sub: "terminal agent for refactors", icon: "claude-code", meta: "daily", vis: "rooms" },
        { name: "Codex", sub: "trying it for reviews", icon: "codex", meta: "sometimes", vis: "only_me" },
      ],
      skills: [
        { name: "PR review checklist", sub: "skill · runs on every pull request", icon: "/pr", meta: "12 runs", vis: "rooms" },
        { name: "Design polish pass", sub: "skill · spacing, contrast, states", icon: "/ui", meta: "5 runs", vis: "everyone" },
        { name: "Deploy preview", sub: "workflow · build + preview link", icon: "⌘D", meta: "weekly", vis: "only_me" },
      ],
      stack: [
        { name: "Next.js", icon: "nextjs", vis: "everyone" },
        { name: "TypeScript", icon: "typescript", vis: "everyone" },
        { name: "Supabase", icon: "supabase", vis: "everyone" },
        { name: "Tailwind", icon: "tailwindcss", vis: "everyone" },
        { name: "Vercel", icon: "vercel", vis: "everyone" },
      ],
      weekTokens: 10_200_000, monthTokens: 34_800_000, allTokens: 78_400_000, weekMins: 1185,
    },
    {
      id: "u_priya", username: "priya", email: "priya@viberooms.dev", display: "Priya N.", avatar: "p05",
      bio: "Shipping a recipe app with Postgres RLS & clean SQL migrations.",
      joined: "sep 2026", tag: "early bird", theme: "morning", token: "viberooms_tok_priya_demo_2026",
      project: { title: "Supabase RLS policies for a recipe app", desc: "Row-level security, shared cookbooks, and instant search.", pct: 78, done: 14, total: 18, due: "due thu", tags: ["supabase", "postgres"], repo: "https://github.com/priya/recipes", tile: "recipe app", vis: "rooms" },
      agents: [
        { name: "Cursor", sub: "daily editor", icon: "cursor", meta: "daily", vis: "everyone" },
        { name: "Claude Code", sub: "migrations & tests", icon: "claude-code", meta: "daily", vis: "rooms" },
      ],
      skills: [
        { name: "RLS policy audit", sub: "skill · verifies every table policy", icon: "/rls", meta: "19 runs", vis: "rooms" },
      ],
      stack: [
        { name: "Supabase", icon: "supabase", vis: "everyone" },
        { name: "TypeScript", icon: "typescript", vis: "everyone" },
        { name: "React", icon: "react", vis: "everyone" },
      ],
      weekTokens: 18_400_000, monthTokens: 58_200_000, allTokens: 142_000_000, weekMins: 1880,
    },
    {
      id: "u_luca", username: "luca", email: "luca@viberooms.dev", display: "Luca M.", avatar: "p11",
      bio: "Design engineer rebuilding portfolio v2 live with v0 and Cursor.",
      joined: "aug 2026", tag: "design eng", theme: "dark", token: "viberooms_tok_luca_demo_2026",
      project: { title: "Portfolio v2 · desk theme", desc: "Interactive warm-lit desk portfolio with custom tokens.", pct: 82, done: 9, total: 11, due: "due sat", tags: ["next.js", "tailwind"], repo: "https://github.com/luca/portfolio-v2", tile: "portfolio v2", vis: "everyone" },
      agents: [
        { name: "v0", sub: "UI exploration", icon: "v0", meta: "daily", vis: "everyone" },
        { name: "Cursor", sub: "production polish", icon: "cursor", meta: "daily", vis: "everyone" },
      ],
      skills: [],
      stack: [
        { name: "Next.js", icon: "nextjs", vis: "everyone" },
        { name: "Tailwind", icon: "tailwindcss", vis: "everyone" },
        { name: "Supabase", icon: "supabase", vis: "everyone" },
      ],
      weekTokens: 16_900_000, monthTokens: 49_500_000, allTokens: 118_500_000, weekMins: 1625,
    },
    {
      id: "u_dev", username: "devp", email: "dev@viberooms.dev", display: "Dev P.", avatar: "p04",
      bio: "Systems & Rust CLI tools, streaming builds every evening.",
      joined: "sep 2026", tag: "rustacean", theme: "night", token: "viberooms_tok_dev_demo_2026",
      project: { title: "Rust CLI from scratch", desc: "Fast local task runner and file watcher in Rust.", pct: 55, done: 11, total: 20, due: "next week", tags: ["rust", "cli"], repo: "", tile: "rust cli", vis: "everyone" },
      agents: [{ name: "Codex", sub: "terminal coding", icon: "codex", meta: "daily", vis: "everyone" }],
      skills: [],
      stack: [{ name: "Rust", icon: "rust", vis: "everyone" }],
      weekTokens: 15_200_000, monthTokens: 44_100_000, allTokens: 96_000_000, weekMins: 1780,
    },
    {
      id: "u_kai", username: "kai", email: "kai@viberooms.dev", display: "Kai W.", avatar: "p10",
      bio: "Agent evals, tool-use harnesses, and late-night builds.",
      joined: "oct 2026", tag: "evals", theme: "sage", token: "viberooms_tok_kai_demo_2026",
      project: { title: "Agent eval harness", desc: "Deterministic benchmark runner for multi-turn agents.", pct: 45, done: 5, total: 11, due: "due mon", tags: ["python", "evals"], repo: "", tile: "agents", vis: "everyone" },
      agents: [{ name: "Gemini", sub: "long-context evals", icon: "gemini", meta: "daily", vis: "everyone" }],
      skills: [],
      stack: [{ name: "Python", icon: "python", vis: "everyone" }, { name: "TypeScript", icon: "typescript", vis: "everyone" }],
      weekTokens: 13_800_000, monthTokens: 39_000_000, allTokens: 81_200_000, weekMins: 1455,
    },
    {
      id: "u_rafi", username: "rafi", email: "rafi@viberooms.dev", display: "Rafi Q.", avatar: "p12",
      bio: "Building developer CLIs and terminal UIs.",
      joined: "oct 2026", tag: "cli", theme: "dark", token: "viberooms_tok_rafi_demo_2026",
      project: { title: "CLI tools", desc: "Composable shell utilities.", pct: 70, done: 7, total: 10, due: "due fri", tags: ["bun", "ts"], repo: "", tile: "cli tools", vis: "rooms" },
      agents: [{ name: "Claude Code", sub: "cli workflows", icon: "claude-code", meta: "daily", vis: "rooms" }],
      skills: [],
      stack: [{ name: "Bun", icon: "bun", vis: "everyone" }],
      weekTokens: 12_100_000, monthTokens: 36_400_000, allTokens: 74_900_000, weekMins: 1610,
    },
    {
      id: "u_noor", username: "noor", email: "noor@viberooms.dev", display: "Noor A.", avatar: "p06",
      bio: "Design systems, typography, and calm interfaces.",
      joined: "sep 2026", tag: "design", theme: "sunset", token: "viberooms_tok_noor_demo_2026",
      project: { title: "Design system tokens", desc: "Multi-theme surface and bezel token kit.", pct: 90, done: 18, total: 20, due: "tomorrow", tags: ["css", "figma"], repo: "", tile: "design system", vis: "everyone" },
      agents: [{ name: "Cursor", sub: "component work", icon: "cursor", meta: "daily", vis: "everyone" }],
      skills: [],
      stack: [{ name: "Figma", icon: "figma", vis: "everyone" }, { name: "React", icon: "react", vis: "everyone" }],
      weekTokens: 11_600_000, monthTokens: 33_200_000, allTokens: 69_000_000, weekMins: 1350,
    },
    {
      id: "u_hana", username: "hana", email: "hana@viberooms.dev", display: "Hana S.", avatar: "p07",
      bio: "Pairing with Claude Code on SaaS pricing & billing.",
      joined: "nov 2026", tag: "indie", theme: "dark", token: "viberooms_tok_hana_demo_2026",
      project: { title: "Pricing page & billing", desc: "Annual toggle and transparent usage tiers.", pct: 60, done: 6, total: 10, due: "due fri", tags: ["react", "tailwind"], repo: "", tile: "pricing page", vis: "everyone" },
      agents: [{ name: "Lovable", sub: "prototyping", icon: "lovable", meta: "daily", vis: "everyone" }],
      skills: [],
      stack: [{ name: "React", icon: "react", vis: "everyone" }],
      weekTokens: 10_900_000, monthTokens: 31_000_000, allTokens: 61_500_000, weekMins: 1270,
    },
    {
      id: "u_jonas", username: "jonas", email: "jonas@viberooms.dev", display: "Jonas R.", avatar: "p03",
      bio: "Writing docs sites and interactive API playgrounds.",
      joined: "oct 2026", tag: "docs", theme: "dark", token: "viberooms_tok_jonas_demo_2026",
      project: { title: "Docs site", desc: "MDX docs with live code blocks.", pct: 50, done: 5, total: 10, due: "due sun", tags: ["astro"], repo: "", tile: "docs site", vis: "everyone" },
      agents: [{ name: "Cursor", sub: "docs", icon: "cursor", meta: "daily", vis: "everyone" }],
      skills: [],
      stack: [{ name: "Astro", icon: "astro", vis: "everyone" }],
      weekTokens: 9_400_000, monthTokens: 28_100_000, allTokens: 54_000_000, weekMins: 1205,
    },
    {
      id: "u_theo", username: "theo", email: "theo@viberooms.dev", display: "Theo B.", avatar: "p13",
      bio: "Terminal UIs, fast test suites, and Bun.",
      joined: "nov 2026", tag: "tui", theme: "night", token: "viberooms_tok_theo_demo_2026",
      project: { title: "Terminal UI", desc: "Keyboard-first API test runner.", pct: 75, done: 9, total: 12, due: "due fri", tags: ["bun"], repo: "", tile: "terminal ui", vis: "everyone" },
      agents: [{ name: "Claude Code", sub: "terminal", icon: "claude-code", meta: "daily", vis: "everyone" }],
      skills: [],
      stack: [{ name: "Bun", icon: "bun", vis: "everyone" }],
      weekTokens: 8_700_000, monthTokens: 25_000_000, allTokens: 48_300_000, weekMins: 1050,
    },
    {
      id: "u_aiko", username: "aiko", email: "aiko@viberooms.dev", display: "Aiko T.", avatar: "p01",
      bio: "Frontend craft and micro-interactions.",
      joined: "oct 2026", tag: "frontend", theme: "morning", token: "viberooms_tok_aiko_demo_2026",
      project: { title: "Motion kit", desc: "Spring transitions for web apps.", pct: 68, done: 8, total: 12, due: "due thu", tags: ["react"], repo: "", tile: "motion kit", vis: "rooms" },
      agents: [{ name: "Cursor", sub: "editor", icon: "cursor", meta: "daily", vis: "everyone" }],
      skills: [],
      stack: [{ name: "React", icon: "react", vis: "everyone" }],
      weekTokens: 7_200_000, monthTokens: 21_000_000, allTokens: 41_000_000, weekMins: 960,
    },
    {
      id: "u_sam", username: "sam", email: "sam@viberooms.dev", display: "Sam O.", avatar: "p15",
      bio: "Fullstack indie hacker.",
      joined: "nov 2026", tag: "fullstack", theme: "dark", token: "viberooms_tok_sam_demo_2026",
      project: { title: "Invoice helper", desc: "Simple invoicing for freelancers.", pct: 40, done: 4, total: 10, due: "next wk", tags: ["nextjs"], repo: "", tile: "invoices", vis: "rooms" },
      agents: [], skills: [], stack: [{ name: "Next.js", icon: "nextjs", vis: "everyone" }],
      weekTokens: 6_100_000, monthTokens: 18_000_000, allTokens: 32_000_000, weekMins: 840,
    },
    {
      id: "u_lena", username: "lena", email: "lena@viberooms.dev", display: "Lena V.", avatar: "p08",
      bio: "Agent refactors and code review automation.",
      joined: "oct 2026", tag: "agents", theme: "dark", token: "viberooms_tok_lena_demo_2026",
      project: { title: "Agent refactors", desc: "Automated multi-file refactor loops.", pct: 80, done: 8, total: 10, due: "due fri", tags: ["ts"], repo: "", tile: "refactors", vis: "everyone" },
      agents: [{ name: "Codex", sub: "refactors", icon: "codex", meta: "daily", vis: "everyone" }],
      skills: [], stack: [{ name: "TypeScript", icon: "typescript", vis: "everyone" }],
      weekTokens: 5_800_000, monthTokens: 17_400_000, allTokens: 30_200_000, weekMins: 790,
    },
    {
      id: "u_omar", username: "omar", email: "omar@viberooms.dev", display: "Omar H.", avatar: "p14",
      bio: "Neovim configs, Lua, and backend Postgres.",
      joined: "sep 2026", tag: "neovim", theme: "dark", token: "viberooms_tok_omar_demo_2026",
      project: { title: "Neovim from zero", desc: "Minimal LSP setup.", pct: 85, done: 17, total: 20, due: "done soon", tags: ["neovim"], repo: "", tile: "neovim", vis: "everyone" },
      agents: [{ name: "Claude", sub: "architecture", icon: "claude", meta: "daily", vis: "everyone" }],
      skills: [], stack: [{ name: "Neovim", icon: "neovim", vis: "everyone" }],
      weekTokens: 5_200_000, monthTokens: 15_900_000, allTokens: 29_100_000, weekMins: 720,
    },
    {
      id: "u_ines", username: "ines", email: "ines@viberooms.dev", display: "Ines R.", avatar: "p09",
      bio: "Product designer learning TypeScript.",
      joined: "nov 2026", tag: "design", theme: "sage", token: "viberooms_tok_ines_demo_2026",
      project: { title: "Empty states", desc: "Friendly illustrations & copy.", pct: 60, done: 6, total: 10, due: "due sat", tags: ["figma"], repo: "", tile: "empty states", vis: "rooms" },
      agents: [], skills: [], stack: [{ name: "Figma", icon: "figma", vis: "everyone" }],
      weekTokens: 4_100_000, monthTokens: 12_500_000, allTokens: 22_000_000, weekMins: 640,
    },
    {
      id: "u_zoe", username: "zoe", email: "zoe@viberooms.dev", display: "Zoe L.", avatar: "p16",
      bio: "Deploying side projects at midnight.",
      joined: "nov 2026", tag: "shipping", theme: "dark", token: "viberooms_tok_zoe_demo_2026",
      project: { title: "Shop storefront", desc: "Fast edge checkout.", pct: 95, done: 19, total: 20, due: "today", tags: ["vercel"], repo: "", tile: "shop", vis: "everyone" },
      agents: [{ name: "Vercel", sub: "deploys", icon: "vercel", meta: "daily", vis: "everyone" }],
      skills: [], stack: [{ name: "Vercel", icon: "vercel", vis: "everyone" }],
      weekTokens: 3_600_000, monthTokens: 10_200_000, allTokens: 19_400_000, weekMins: 580,
    },
  ];

  db.exec("BEGIN");
  try {
    const insUser = db.prepare(`
      INSERT INTO users (
        id, username, email, password_hash, display_name, avatar, bio, joined_label, tag_label,
        theme, api_token, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insSetup = db.prepare(`
      INSERT INTO user_setup_items (id, user_id, kind, name, subtitle, icon, meta, visibility, sort_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insProj = db.prepare(`
      INSERT INTO user_projects (id, user_id, title, description, progress_pct, tasks_done, tasks_total, due_label, tags_json, repo_url, tile_label, visibility, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insTok = db.prepare(`
      INSERT INTO token_usage (id, user_id, tokens, agent, project, source, recorded_at)
      VALUES (?, ?, ?, ?, ?, 'seed', ?)
    `);

    for (const u of demoUsers) {
      insUser.run(u.id, u.username, u.email, demoPass, u.display, u.avatar, u.bio, u.joined, u.tag, u.theme, u.token, u.id === "u_mira" ? 0 : 1, now);
      u.agents.forEach((a, idx) => insSetup.run(id("su", `${u.username}_a${idx}`), u.id, "agent", a.name, a.sub, a.icon, a.meta, a.vis, idx, now));
      u.skills.forEach((s, idx) => insSetup.run(id("su", `${u.username}_s${idx}`), u.id, "skill", s.name, s.sub, s.icon, s.meta, s.vis, idx, now));
      u.stack.forEach((st, idx) => insSetup.run(id("su", `${u.username}_t${idx}`), u.id, "stack", st.name, "", st.icon, "", st.vis, idx, now));
      insProj.run(id("pr", u.username), u.id, u.project.title, u.project.desc, u.project.pct, u.project.done, u.project.total, u.project.due, JSON.stringify(u.project.tags), u.project.repo, u.project.tile, u.project.vis, now);

      // Token usage: split into this week, earlier this month, and older
      insTok.run(id("tk", `${u.username}_w1`), u.id, Math.round(u.weekTokens * 0.55), u.agents[0]?.icon || "cursor", u.project.tile, daysAgoIso(1, 20, 0));
      insTok.run(id("tk", `${u.username}_w2`), u.id, Math.round(u.weekTokens * 0.45), u.agents[0]?.icon || "cursor", u.project.tile, daysAgoIso(3, 18, 0));
      const extraMonth = Math.max(0, u.monthTokens - u.weekTokens);
      if (extraMonth > 0) insTok.run(id("tk", `${u.username}_m1`), u.id, extraMonth, u.agents[0]?.icon || "cursor", u.project.tile, daysAgoIso(14, 16, 0));
      const extraAll = Math.max(0, u.allTokens - u.monthTokens);
      if (extraAll > 0) insTok.run(id("tk", `${u.username}_all`), u.id, extraAll, u.agents[0]?.icon || "cursor", u.project.tile, daysAgoIso(45, 16, 0));
    }

    // Study Rooms
    const rooms = [
      { id: "r_slow", slug: "slow-evenings", name: "Slow evenings", desc: "Quiet desk-lamp coworking with synced 25/5 pomodoro blocks.", cat: "quiet", mode: "quiet room · pomodoro 25/5", fm: 25, bm: 5, one: 0, max: 64, tags: ["quiet", "pomodoro"], sched: null, camOpt: 0, invite: "slow25", rem: 1122 },
      { id: "r_deep", slug: "deep-work-no-chat", name: "Deep work · no chat", desc: "Long 50/10 focus blocks, microphones off.", cat: "quiet", mode: "50/10", fm: 50, bm: 10, one: 0, max: 48, tags: ["quiet", "cursor"], sched: null, camOpt: 0, invite: "deep50", rem: 2410 },
      { id: "r_ship", slug: "ship-it-sunday", name: "Ship It Sunday", desc: "Build in public, demo at the top of the hour.", cat: "build_in_public", mode: "25/5", fm: 25, bm: 5, one: 0, max: 48, tags: ["build in public", "claude code"], sched: null, camOpt: 0, invite: "shipit", rem: 980 },
      { id: "r_lamp", slug: "late-night-lamp", name: "Late night lamp", desc: "Cozy late-night shipping with lo-fi & rain sounds.", cat: "late_night", mode: "45/15", fm: 45, bm: 15, one: 0, max: 32, tags: ["late night", "lo-fi"], sched: null, camOpt: 1, invite: "lamp45", rem: 1840 },
      { id: "r_cafe", slug: "cafe-table", name: "Café table", desc: "Camera optional, casual table for morning or afternoon sprints.", cat: "pomodoro", mode: "25/5", fm: 25, bm: 5, one: 0, max: 24, tags: ["camera optional"], sched: null, camOpt: 1, invite: "cafe25", rem: 1320 },
      { id: "r_evals", slug: "agents-and-evals", name: "Agents & evals", desc: "Prompt engineering, tool harnesses, and eval runs.", cat: "build_in_public", mode: "25/5", fm: 25, bm: 5, one: 0, max: 24, tags: ["codex", "evals"], sched: null, camOpt: 0, invite: "evals25", rem: 1100 },
      { id: "r_morning", slug: "morning-pages", name: "Morning pages", desc: "Early 07:00 writing & planning session.", cat: "quiet", mode: "07:00 · 6 waiting", fm: 25, bm: 5, one: 0, max: 32, tags: ["scheduled"], sched: "07:00", camOpt: 1, invite: "morn07", rem: 1500 },
      { id: "r_pair", slug: "pair-with-priya", name: "1:1 Pair · Priya & Mira", desc: "Private 1:1 pairing room for RLS & auth debugging.", cat: "one_on_one", mode: "1:1 · 25/5", fm: 25, bm: 5, one: 1, max: 2, tags: ["1:1", "pairing"], sched: null, camOpt: 0, invite: "pair1on1", rem: 1500 },
    ];

    const insRoom = db.prepare(`
      INSERT INTO rooms (
        id, slug, name, description, category, mode_label, focus_minutes, break_minutes,
        is_one_on_one, max_participants, tags_json, scheduled_for, camera_optional, invite_code,
        created_by, timer_status, timer_phase, timer_round, timer_total_rounds, timer_remaining_sec,
        timer_updated_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'u_mira', 'running', 'focus', 3, 4, ?, ?, ?)
    `);
    for (const r of rooms) {
      insRoom.run(r.id, r.slug, r.name, r.desc, r.cat, r.mode, r.fm, r.bm, r.one, r.max, JSON.stringify(r.tags), r.sched, r.camOpt, r.invite, r.rem, now, now);
    }

    // Demo participants in Slow evenings (36 demo participants so with Mira it's ~37-38 across 3 pages!)
    const insPart = db.prepare(`
      INSERT INTO room_demo_participants (id, room_id, user_id, is_terminal, terminal_file, terminal_html, is_muted, is_talking, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const slowRoster = [
      { uid: "u_aiko", term: 0, muted: 0, talk: 0 },
      { uid: "u_jonas", term: 0, muted: 1, talk: 0 },
      { uid: "u_theo", term: 1, file: "zsh", html: "<span class=p>theo@desk</span> ~/api $ bun test\n<span class=g>✓ 42 pass</span>  0 fail\n<span class=p>theo@desk</span> ~/api $ <span class=cur></span>", muted: 0, talk: 0 },
      { uid: "u_dev", term: 0, muted: 0, talk: 0 },
      { uid: "u_priya", term: 0, muted: 0, talk: 1 },
      { uid: "u_sam", term: 0, muted: 0, talk: 0 },
      { uid: "u_lena", term: 0, muted: 0, talk: 0 },
      { uid: "u_noor", term: 0, muted: 1, talk: 0 },
      { uid: "u_hana", term: 0, muted: 0, talk: 0 },
      { uid: "u_omar", term: 1, file: "rls.ts — nvim", html: "<span class=ln>12</span> <span class=k>export async function</span> rls()\n<span class=ln>13</span>   <span class=k>const</span> { data } =\n<span class=ln>14</span>     <span class=k>await</span> sb.from(<span class=s>&quot;posts&quot;</span>)\n<span class=ln>15</span>   <span class=k>return</span> data\n<span class=ln>16</span> }", muted: 0, talk: 0 },
      { uid: "u_ines", term: 0, muted: 0, talk: 0 },
      { uid: "u_kai", term: 0, muted: 0, talk: 0 },
      { uid: "u_luca", term: 0, muted: 1, talk: 0 },
      { uid: "u_rafi", term: 0, muted: 1, talk: 0 },
      { uid: "u_zoe", term: 1, file: "zsh", html: "<span class=p>zoe</span> ~/shop $ vercel deploy\nbuilding…\n<span class=g>✓ ready</span> in 23s\nshop-zoe.vercel.app", muted: 0, talk: 0 },
    ];
    slowRoster.forEach((p, idx) => {
      insPart.run(id("rp", `slow_${idx}`), "r_slow", p.uid, p.term, p.file || "", p.html || "", p.muted, p.talk, idx);
    });
    // Add page 2 & page 3 participants in Slow evenings (repeat demo users with varied terminal/camera states so paging works!)
    const extraUids = ["u_priya", "u_dev", "u_kai", "u_rafi", "u_noor", "u_hana", "u_jonas", "u_theo", "u_aiko", "u_sam", "u_lena", "u_omar", "u_ines", "u_zoe", "u_luca", "u_dev", "u_priya", "u_kai", "u_rafi", "u_noor", "u_hana"];
    extraUids.forEach((uid, i) => {
      const isTerm = i % 4 === 2 ? 1 : 0;
      insPart.run(
        id("rp", `slow_p2_${i}`),
        "r_slow",
        uid,
        isTerm,
        isTerm ? "zsh" : "",
        isTerm ? "<span class=p>dev</span> ~/cli $ cargo test\n<span class=g>✓ 18 passed</span>" : "",
        i % 3 === 0 ? 1 : 0,
        0,
        16 + i
      );
    });

    // Demo participants for other rooms (so preview thumbnails & rooms look alive)
    const otherRoomParticipants: Record<string, string[]> = {
      r_deep: ["u_dev", "u_jonas", "u_aiko", "u_hana", "u_theo", "u_noor"],
      r_ship: ["u_luca", "u_sam", "u_omar", "u_ines", "u_rafi", "u_lena"],
      r_lamp: ["u_priya", "u_zoe", "u_aiko", "u_kai", "u_jonas", "u_sam"],
      r_cafe: ["u_noor", "u_lena", "u_luca", "u_dev", "u_omar", "u_theo"],
      r_evals: ["u_rafi", "u_priya", "u_kai", "u_sam", "u_jonas", "u_ines"],
      r_morning: ["u_hana", "u_ines", "u_zoe", "u_aiko", "u_priya", "u_luca"],
      r_pair: ["u_priya"],
    };
    for (const [rid, uids] of Object.entries(otherRoomParticipants)) {
      uids.forEach((uid, idx) => {
        const isTerm = idx === 4 && rid !== "r_pair" ? 1 : 0;
        insPart.run(id("rp", `${rid}_${idx}`), rid, uid, isTerm, isTerm ? "zsh" : "", isTerm ? "$ npm run dev\n<span class=g>ready</span>" : "", idx % 2, 0, idx);
      });
    }

    // Initial room chat messages
    const insRMsg = db.prepare("INSERT INTO room_messages (id, room_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)");
    insRMsg.run("rm_1", "r_slow", "u_priya", "starting round 3 — finishing the RLS policy tests!", daysAgoIso(0, 19, 10));
    insRMsg.run("rm_2", "r_slow", "u_theo", "42 tests green on the api rewrite, moving to webhooks", daysAgoIso(0, 19, 14));
    insRMsg.run("rm_3", "r_slow", "u_mira", "shipping the onboarding flow before the break", daysAgoIso(0, 19, 18));

    // Mira's personal tasks
    const insTask = db.prepare("INSERT INTO tasks (id, user_id, title, done, minutes_spent, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
    insTask.run("t_1", "u_mira", "Fix auth redirect", 1, 25, 0, now);
    insTask.run("t_2", "u_mira", "Write onboarding copy", 1, 50, 0, now);
    insTask.run("t_3", "u_mira", "Ship onboarding flow", 0, 18, 1, now);
    insTask.run("t_4", "u_mira", "Review Priya's PR", 0, 0, 0, now);

    // Focus sessions (real data for Home today's focus, Sessions 18-week heatmap, streaks, and Time leaderboard)
    const insFocus = db.prepare(`
      INSERT INTO focus_sessions (id, user_id, room_id, room_name, task_title, duration_minutes, rounds, started_at, ended_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    // Mira's today sessions = 130m (2h 10m)
    insFocus.run("fs_m_today1", "u_mira", "r_slow", "Slow evenings", "Ship onboarding flow", 80, 3, daysAgoIso(0, 17, 30), daysAgoIso(0, 18, 50));
    insFocus.run("fs_m_today2", "u_mira", "r_deep", "Deep work · no chat", "Fix auth redirect", 50, 2, daysAgoIso(0, 14, 15), daysAgoIso(0, 15, 5));

    // Mira's 12-day streak + 18-week history
    const miraHistory: Array<{ d: number; mins: number; room: string; rid: string; task: string; rounds: number }> = [
      { d: 1, mins: 125, room: "Late night lamp", rid: "r_lamp", task: "Write onboarding copy", rounds: 5 },
      { d: 2, mins: 75, room: "Café table", rid: "r_cafe", task: "Supabase schema", rounds: 3 },
      { d: 3, mins: 45, room: "Slow evenings", rid: "r_slow", task: "Review Priya's PR", rounds: 2 },
      { d: 4, mins: 90, room: "Ship It Sunday", rid: "r_ship", task: "Landing page polish", rounds: 3 },
      { d: 5, mins: 140, room: "Slow evenings", rid: "r_slow", task: "Theme tokens pass", rounds: 5 },
      { d: 6, mins: 110, room: "Slow evenings", rid: "r_slow", task: "Magic link auth", rounds: 4 },
      { d: 7, mins: 60, room: "Deep work · no chat", rid: "r_deep", task: "Empty states", rounds: 2 },
      { d: 8, mins: 95, room: "Slow evenings", rid: "r_slow", task: "API validation", rounds: 4 },
      { d: 9, mins: 115, room: "Late night lamp", rid: "r_lamp", task: "Tile bezel CSS", rounds: 4 },
      { d: 10, mins: 85, room: "Slow evenings", rid: "r_slow", task: "Room timer sync", rounds: 3 },
      { d: 11, mins: 105, room: "Slow evenings", rid: "r_slow", task: "Database migrations", rounds: 4 },
    ];
    miraHistory.forEach((h, i) => {
      insFocus.run(`fs_m_hist_${i}`, "u_mira", h.rid, h.room, h.task, h.mins, h.rounds, daysAgoIso(h.d, 18, 0), daysAgoIso(h.d, 19, 30));
    });
    // Scatter earlier sessions across 18 weeks (days 13..125) for a natural-looking heatmap:
    // seeded PRNG, weekday/weekend rhythm, occasional lighter weeks and rest days.
    let rngState = 20261229;
    const rand = () => {
      rngState = (rngState * 1664525 + 1013904223) >>> 0;
      return rngState / 4294967296;
    };
    for (let d = 13; d <= 125; d++) {
      const dow = new Date(Date.now() - d * 86400_000).getDay();
      const weekend = dow === 0 || dow === 6;
      const weekIdx = Math.floor(d / 7);
      const weekEnergy = [0.9, 0.6, 1, 0.8, 0.35, 0.95, 0.7, 1, 0.5, 0.85, 0.75, 0.4, 0.9, 0.65, 1, 0.8, 0.55, 0.9][weekIdx % 18];
      const pFocus = (weekend ? 0.42 : 0.84) * weekEnergy + 0.05;
      if (rand() < pFocus) {
        const base = weekend ? 30 : 55;
        const mins = Math.round(base + rand() * (weekend ? 90 : 120));
        const roomNames = ["Slow evenings", "Late night lamp", "Deep work · no chat", "Café table"];
        const rName = roomNames[d % roomNames.length];
        insFocus.run(`fs_m_old_${d}`, "u_mira", "r_slow", rName, "Focus block", mins, Math.max(1, Math.round(mins / 25)), daysAgoIso(d, 18, 0), daysAgoIso(d, 19, 0));
      }
    }

    // Focus sessions for other builders (so Time spent leaderboard is real!)
    for (const u of demoUsers) {
      if (u.id === "u_mira") continue;
      // Varied streaks: each builder focused on a different set of recent days.
      const streakPlan: Record<string, number[]> = {
        u_priya: [0, 1, 2, 3, 4, 5, 6, 8],
        u_luca: [0, 1, 2, 4, 5],
        u_dev: [1, 2, 3, 4, 5, 6, 7, 8, 9],
        u_kai: [0, 1],
        u_rafi: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
        u_noor: [0, 2, 3],
        u_hana: [1, 2, 3, 4],
        u_theo: [0, 1, 2, 3, 4, 5],
        u_aiko: [0, 1, 2],
        u_sam: [2, 3, 4, 5],
        u_jonas: [0, 1, 2, 3, 4, 5, 6, 7],
        u_lena: [0],
        u_omar: [1, 2],
        u_ines: [0, 1, 2, 3],
        u_zoe: [3, 4, 5],
      };
      const days = streakPlan[u.id] || [0, 1, 2];
      const recent = days.filter((d) => d < 7);
      const perDay = Math.round(u.weekMins / Math.max(1, recent.length));
      for (const d of days) {
        const mins = d < 7 ? perDay : Math.round(perDay * 0.8);
        insFocus.run(id("fs", `${u.username}_d${d}`), u.id, "r_slow", "Slow evenings", u.project.title, mins, Math.max(1, Math.round(mins / 25)), daysAgoIso(d, 17, 0), daysAgoIso(d, 19, 0));
      }
      insFocus.run(id("fs", `${u.username}_m1`), u.id, "r_deep", "Deep work · no chat", u.project.title, Math.round(u.weekMins * 1.4), 8, daysAgoIso(14, 16, 0), daysAgoIso(14, 19, 0));
      insFocus.run(id("fs", `${u.username}_all`), u.id, "r_ship", "Ship It Sunday", u.project.title, Math.round(u.weekMins * 2.2), 12, daysAgoIso(45, 16, 0), daysAgoIso(45, 19, 0));
    }

    // Upcoming scheduled sessions for Mira
    const insSched = db.prepare("INSERT INTO scheduled_sessions (id, user_id, title, room_slug, subtitle, scheduled_time, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
    insSched.run("ss_1", "u_mira", "Slow evenings", "slow-evenings", "today · with Priya, Jonas", "22:00", now);
    insSched.run("ss_2", "u_mira", "Morning pages", "morning-pages", "wed · 6 going", "07:00", now);
    insSched.run("ss_3", "u_mira", "Watch party · agents talk", "agents-talk", "fri · hosted by Priya", "21:30", now);
    insSched.run("ss_4", "u_mira", "Deep work · no chat", "deep-work-no-chat", "sat · solo block", "14:00", now);

    // Livestreams
    const insStream = db.prepare(`
      INSERT INTO livestreams (
        id, host_user_id, title, category, visibility, tags_json, status, viewer_count,
        show_setup, show_project, show_timer, allow_watch_parties, code_preview, code_tab, scheduled_label, started_at
      ) VALUES (?, ?, ?, ?, 'public', ?, ?, ?, 1, 1, 0, 1, ?, ?, ?, ?)
    `);
    const lucaCode = `// portfolio v2 — built live
export default function Home() {
  const projects = useProjects()
  return (
    <main className="desk">
      <Lamp glow="amber" />
      {projects.map(p => (
        <Card key={p.id} {...p} />
      ))}
    </main>
  )
}`;
    const hanaCode = `hana@studio $ claude
> redesign the pricing page
• reading app/pricing.tsx
• editing 3 files…
✓ added annual toggle`;

    insStream.run("ls_luca", "u_luca", "Rebuilding my portfolio with v0, live", "Coding", JSON.stringify(["build in public", "v0", "next.js"]), "live", 214, lucaCode, "page.tsx", "", daysAgoIso(0, 18, 25));
    insStream.run("ls_dev", "u_dev", "Rust CLI from scratch, ep. 12", "Coding", JSON.stringify(["rust", "cli"]), "live", 96, "", "", "", daysAgoIso(0, 18, 50));
    insStream.run("ls_priya", "u_priya", "Supabase RLS deep dive", "Coding", JSON.stringify(["backend", "supabase"]), "live", 58, "", "", "", daysAgoIso(0, 19, 5));
    insStream.run("ls_hana", "u_hana", "Pairing with Claude Code on a SaaS", "Agents", JSON.stringify(["agents", "claude code"]), "live", 41, hanaCode, "claude", "", daysAgoIso(0, 19, 15));
    // Scheduled streams
    insStream.run("ls_sched_1", "u_lena", "Agent refactors", "Agents", JSON.stringify(["agents"]), "scheduled", 0, "", "", "19:00 · in 42m", now);
    insStream.run("ls_sched_2", "u_omar", "Neovim from zero", "Coding", JSON.stringify(["neovim"]), "scheduled", 0, "", "", "20:30 · in 2h 12m", now);
    insStream.run("ls_sched_3", "u_kai", "A CLI with Codex", "Agents", JSON.stringify(["agents", "codex"]), "scheduled", 0, "", "", "22:00 · late night", now);

    // Stream chat messages for Luca's stream
    const insSMsg = db.prepare("INSERT INTO stream_messages (id, stream_id, user_id, body, is_system, created_at) VALUES (?, ?, ?, ?, ?, ?)");
    insSMsg.run("sm_1", "ls_luca", "u_ines", "the lamp component is cute", 0, daysAgoIso(0, 19, 1));
    insSMsg.run("sm_2", "ls_luca", "u_theo", "Theo B. joined", 1, daysAgoIso(0, 19, 2));
    insSMsg.run("sm_3", "ls_luca", "u_lena", "the lamp glow is so cozy", 0, daysAgoIso(0, 19, 3));
    insSMsg.run("sm_4", "ls_luca", "u_rafi", "which model does v0 use here?", 0, daysAgoIso(0, 19, 4));
    insSMsg.run("sm_5", "ls_luca", "u_luca", "whatever v0 picks, i just prompt it", 0, daysAgoIso(0, 19, 5));
    insSMsg.run("sm_6", "ls_luca", "u_jonas", "can you share the desk theme tokens?", 0, daysAgoIso(0, 19, 6));
    insSMsg.run("sm_7", "ls_luca", "u_kai", "love the card hover", 0, daysAgoIso(0, 19, 7));
    insSMsg.run("sm_8", "ls_luca", "u_mira", "adding this to my build list", 0, daysAgoIso(0, 19, 8));
    insSMsg.run("sm_9", "ls_luca", "u_theo", "audio is crisp today", 0, daysAgoIso(0, 19, 9));
    insSMsg.run("sm_10", "ls_luca", "u_luca", "tokens are in my setup, linked below", 0, daysAgoIso(0, 19, 10));
    insSMsg.run("sm_11", "ls_luca", "u_omar", "ship it!", 0, daysAgoIso(0, 19, 11));

    // Follows
    const insFollow = db.prepare("INSERT INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?)");
    insFollow.run("u_mira", "u_priya", now);
    insFollow.run("u_mira", "u_dev", now);
    insFollow.run("u_priya", "u_luca", now);
    insFollow.run("u_kai", "u_luca", now);

    // Watch party
    const chapters = [
      { time: "00:00", sec: 0, title: "Intro · what shipped this week" },
      { time: "07:40", sec: 460, title: "Prompt patterns for refactors" },
      { time: "16:05", sec: 965, title: "Live refactor with an agent" },
      { time: "29:30", sec: 1770, title: "Review gates before merge" },
      { time: "41:15", sec: 2475, title: "Q&A and wrap-up" },
    ];
    db.prepare(`
      INSERT INTO watch_parties (
        id, slug, title, subtitle, host_user_id, video_url, video_title, video_source,
        duration_sec, playback_state, position_sec, position_updated_at, autoplay_next, chapters_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      "wp_agents", "agents-talk", "Friday night watch party", "agents talk · hosted by Priya",
      "u_priya", "", "Agents, prompts & shipping · ep. 42", "demo",
      2890, "playing", 1104, now, JSON.stringify(chapters), now
    );

    const insQueue = db.prepare(`
      INSERT INTO party_queue (id, party_id, title, author_label, duration_label, video_url, video_source, thumb_avatar, thumb_term, suggested_by, played, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `);
    insQueue.run("pq_1", "wp_agents", "Rust CLI, ep. 13", "Dev P. · 32 min", "32 min", "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube", "p04", "", "u_dev", now);
    insQueue.run("pq_2", "wp_agents", "Designing empty states", "Hana S. · 18 min", "18 min", "https://www.youtube.com/watch?v=jNQXAC9IVRw", "youtube", "p07", "", "u_hana", now);

    const insVote = db.prepare("INSERT INTO party_queue_votes (queue_item_id, user_id, created_at) VALUES (?, ?, ?)");
    ["u_priya", "u_jonas", "u_kai", "u_rafi"].forEach((uid) => insVote.run("pq_1", uid, now));
    ["u_hana", "u_mira"].forEach((uid) => insVote.run("pq_2", uid, now));

    const insPMsg = db.prepare("INSERT INTO party_messages (id, party_id, user_id, body, is_system, created_at) VALUES (?, ?, ?, ?, ?, ?)");
    insPMsg.run("pm_1", "wp_agents", "u_priya", "Priya started playback", 1, daysAgoIso(0, 18, 20));
    insPMsg.run("pm_2", "wp_agents", "u_jonas", "wait, pause, I missed that", 0, daysAgoIso(0, 18, 21));
    insPMsg.run("pm_3", "wp_agents", "u_priya", "rewinding 10s", 0, daysAgoIso(0, 18, 22));
    insPMsg.run("pm_4", "wp_agents", "u_kai", "that refactor was wild", 0, daysAgoIso(0, 18, 23));
    insPMsg.run("pm_5", "wp_agents", "u_mira", "saving this prompt pattern", 0, daysAgoIso(0, 18, 24));
    insPMsg.run("pm_6", "wp_agents", "u_rafi", "does anyone use this in prod?", 0, daysAgoIso(0, 18, 25));
    insPMsg.run("pm_7", "wp_agents", "u_priya", "we do, with review gates", 0, daysAgoIso(0, 18, 26));

    // Default reminder on scheduled stream 2
    db.prepare("INSERT INTO room_reminders (user_id, target_type, target_id, created_at) VALUES ('u_mira', 'stream', 'ls_sched_2', ?)").run(now);

    db.exec("COMMIT");
    console.log("Seeded viberooms database with demo users, rooms, streams, watch party, sessions & leaderboard data.");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

// Run when executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  seedDatabase(process.argv.includes("--force"));
}
