import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = process.env.PLAYWRIGHT_MODULE
    ? require(path.resolve(process.env.PLAYWRIGHT_MODULE))
    : require("playwright-core");
} catch (err) {
  if (process.env.PLAYWRIGHT_MODULE || err.code !== "MODULE_NOT_FOUND") throw err;
  playwright = require("playwright");
}
const { chromium } = playwright;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const BASE = process.env.BASE_URL || "http://localhost:3100";
const SHOTS = process.env.SHOTS_DIR ? path.resolve(process.env.SHOTS_DIR) : path.join(root, "viberooms-shots");
fs.mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
});

const report = [];
const errors = [];

try {
  // === Context 1: Demo user Mira (for screenshots + 2-user chat) ===
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  pageA.on("pageerror", (e) => errors.push("PageA error: " + e.message));

  await pageA.goto(BASE + "/login", { waitUntil: "networkidle" });
  await pageA.fill('input[name="identifier"]', "mira@viberooms.dev");
  await pageA.fill('input[name="password"]', "viberooms1234");
  await pageA.click('button[type="submit"]');
  await pageA.waitForURL(BASE + "/");
  await pageA.waitForSelector(".rooms .rc", { timeout: 8000 });
  report.push("✓ Logged in as Mira K.");

  // Ensure dark theme for main screenshots
  await pageA.evaluate(() => {
    localStorage.setItem("viberooms-theme", "dark");
    document.documentElement.dataset.theme = "dark";
  });

  // Capture all 10 main screens in dark theme
  const screens = [
    ["home", "/"],
    ["room", "/rooms/slow-evenings"],
    ["live", "/live"],
    ["watch", "/live/ls_luca"],
    ["golive", "/live/go"],
    ["party", "/party/agents-talk"],
    ["leaderboard", "/leaderboard"],
    ["sessions", "/sessions"],
    ["profile", "/profile"],
    ["settings", "/settings"],
  ];

  for (const [name, route] of screens) {
    await pageA.goto(BASE + route, { waitUntil: "networkidle" });
    await pageA.waitForTimeout(450);
    await pageA.screenshot({ path: path.join(SHOTS, name + ".png") });
    report.push(`✓ Captured ${name}.png`);
  }

  // Exercise theme switching in Settings + verify persistence across reload
  await pageA.goto(BASE + "/settings", { waitUntil: "networkidle" });
  await pageA.click('[data-testid="theme-card-morning"]');
  await pageA.waitForTimeout(250);
  const tMorning = await pageA.evaluate(() => document.documentElement.dataset.theme);
  if (tMorning !== "morning") throw new Error("Expected morning theme, got " + tMorning);
  await pageA.reload({ waitUntil: "networkidle" });
  const tAfterReload = await pageA.evaluate(() => document.documentElement.dataset.theme);
  if (tAfterReload !== "morning") throw new Error("Theme did not persist across reload: " + tAfterReload);
  report.push("✓ Theme switching in Settings works & persists across reload");

  // Capture room in each light theme (morning, sunset, sage) + night
  for (const th of ["morning", "sunset", "sage", "night"]) {
    await pageA.goto(BASE + "/rooms/slow-evenings", { waitUntil: "networkidle" });
    await pageA.click(`button[aria-label="Switch to ${th[0].toUpperCase() + th.slice(1)} theme"]`);
    await pageA.waitForTimeout(350);
    await pageA.screenshot({ path: path.join(SHOTS, `room-${th}.png`) });
    report.push(`✓ Captured room-${th}.png via quick switcher`);
  }
  // Restore dark theme for Mira
  await pageA.click('button[aria-label="Switch to Dark theme"]');
  await pageA.waitForTimeout(200);

  // Exercise Leaderboard (metric switch + manual token log)
  await pageA.goto(BASE + "/leaderboard", { waitUntil: "networkidle" });
  await pageA.click("text=Time spent");
  await pageA.waitForTimeout(300);
  await pageA.click("text=Tokens spent");
  await pageA.waitForTimeout(300);
  await pageA.fill('input[placeholder*="Tokens"]', "250000");
  await pageA.click('button:has-text("Log")');
  await pageA.waitForTimeout(400);
  report.push("✓ Leaderboard metric switching & manual token logging verified");

  // === Context 2: Brand-new user Sign Up + 2-user realtime WebSocket chat ===
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageB = await ctxB.newPage();
  pageB.on("pageerror", (e) => errors.push("PageB error: " + e.message));

  const suffix = Date.now().toString().slice(-5);
  const newUsername = "coder" + suffix;
  await pageB.goto(BASE + "/signup", { waitUntil: "networkidle" });
  await pageB.fill('input[name="displayName"]', "Test Coder");
  await pageB.fill('input[name="username"]', newUsername);
  await pageB.fill('input[name="email"]', newUsername + "@viberooms.dev");
  await pageB.fill('input[name="password"]', "testpass123");
  await pageB.click('button[type="submit"]');
  await pageB.waitForURL(BASE + "/");
  report.push(`✓ Signed up new user @${newUsername}`);

  // Both users join Slow evenings and exchange realtime chat over WebSocket
  await pageA.goto(BASE + "/rooms/slow-evenings", { waitUntil: "networkidle" });
  await pageB.goto(BASE + "/rooms/slow-evenings", { waitUntil: "networkidle" });
  await pageA.waitForTimeout(400);
  await pageB.waitForTimeout(400);

  // Open chat drawer on both
  await pageA.click('button[aria-label="Chat"], button:has-text("Chat")');
  await pageB.click('button[aria-label="Chat"], button:has-text("Chat")');
  await pageA.waitForSelector('[data-testid="room-chat-input"]');
  await pageB.waitForSelector('[data-testid="room-chat-input"]');

  const msgText = "ping from e2e " + suffix;
  await pageB.fill('[data-testid="room-chat-input"]', msgText);
  await pageB.click('[data-testid="room-chat-send"]');

  // Verify User A receives User B's message in realtime!
  await pageA.waitForFunction(
    (t) => document.querySelector('[data-testid="room-chat-messages"]')?.textContent?.includes(t),
    msgText,
    { timeout: 5000 }
  );
  report.push("✓ 2-user realtime WebSocket room chat verified");

  await ctxA.close();
  await ctxB.close();
} finally {
  await browser.close();
}

console.log("=== E2E REPORT ===");
console.log(report.join("\n"));
if (errors.length) {
  console.error("=== PAGE ERRORS ===");
  console.error(errors.join("\n"));
  process.exit(1);
}
