// Types into monkeytype as fast as possible to check that anticheat / wpm caps are off.
//
// Usage:
//   node fast-type.mjs --login        open browser, log in by hand, close window when done
//   node fast-type.mjs [options]      run a test with the saved login
//
// Options:
//   --url <url>        site (default https://test.cctype.app)
//   --delay <ms>       delay between keystrokes (default 0)
//   --headed           show the browser
//   --chromium <path>  chromium binary (default: chromium on PATH)
//
// Login is kept in ./profile next to this script.

import { chromium } from "playwright-core";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i === -1 ? def : args[i + 1];
};
const flag = (name) => args.includes(name);

const url = opt("--url", "https://test.cctype.app");
const delay = Number(opt("--delay", "0"));
const login = flag("--login");
const headed = login || flag("--headed");
const executablePath =
  opt("--chromium") ?? execSync("command -v chromium").toString().trim();
const dir = path.dirname(fileURLToPath(import.meta.url));

const ctx = await chromium.launchPersistentContext(path.join(dir, "profile"), {
  executablePath,
  headless: !headed,
  viewport: { width: 1400, height: 900 },
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
// never use cached assets: after a redeploy, a cached index.html points at old
// asset hashes that no longer exist
const cdp = await ctx.newCDPSession(page);
await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });

if (login) {
  await page.goto(`${url}/login`);
  console.log("Log in, then close the browser window.");
  await new Promise((r) => ctx.on("close", r));
  process.exit(0);
}

const saves = [];
page.on("response", async (res) => {
  if (!res.url().includes("/results") || res.request().method() !== "POST") return;
  let body = "";
  try {
    body = await res.text();
  } catch {}
  const sent = res.request().postDataJSON()?.result;
  saves.push(
    `POST /results wpm=${sent?.wpm} raw=${sent?.rawWpm} acc=${sent?.acc} -> ${res.status()} ${body.slice(0, 300)}`,
  );
});

page.on("requestfailed", (req) => {
  if (req.url().includes("/results") && req.method() === "POST") {
    const size = req.postData()?.length ?? 0;
    saves.push(`POST /results failed (${req.failure()?.errorText}), body ${(size / 1024).toFixed(0)} kB`);
  }
});

await page.goto(url, { waitUntil: "networkidle" });

const reject = page.getByRole("button", { name: "reject non-essential" });
if (await reject.isVisible().catch(() => false)) await reject.click();
await page.waitForTimeout(500);
await page.locator("#words").click({ force: true });
await page.waitForTimeout(300);

const start = Date.now();
while (!(await page.locator("#result").isVisible())) {
  const cur = await page.evaluate(() => {
    const el = document.querySelector("#words .word.active");
    return el
      ? { i: el.dataset.wordindex, word: [...el.querySelectorAll("letter")].map((l) => l.textContent).join("") }
      : null;
  });
  if (cur === null) {
    await page.waitForTimeout(10);
    continue;
  }
  await page.keyboard.type(cur.word + " ", { delay });
  // wait until the page has moved on, so keys never run ahead of the UI
  await page
    .waitForFunction(
      (i) =>
        document.querySelector("#words .word.active")?.dataset.wordindex !== i ||
        !!document.querySelector("#result"),
      cur.i,
      { timeout: 2000, polling: "raf" },
    )
    .catch(() => {});
  if (Date.now() - start > 180_000) throw new Error("timeout waiting for result screen");
}

await page.waitForTimeout(3000); // let the result save
const stats = await page.evaluate(() => ({
  result: document.querySelector("#resultScreenshotTarget")?.innerText.replace(/\s+/g, " ").trim(),
  notices: [...document.querySelectorAll("[class*=notif], [class*=Notif]")]
    .map((n) => n.innerText.replace(/\s+/g, " ").trim())
    .filter(Boolean),
}));

console.log(stats.result);
console.log("notices:", stats.notices);
if (saves.length === 0) console.log("no save request sent (not logged in, or frontend refused to save)");
for (const s of saves) console.log(s);
await page.screenshot({ path: path.join(dir, "result.png") });
console.log(`screenshot: ${path.join(dir, "result.png")}`);
await ctx.close();
