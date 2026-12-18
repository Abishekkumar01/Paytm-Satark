// Visual QA with real device emulation. Usage: node shoot.mjs [routes comma-separated] [phone|desk|both]
// Writes ../../qa/<name>.<device>.png and prints console errors / failed requests per page.
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE || "http://localhost:3100";
const OUT = path.resolve(import.meta.dirname, "../../qa");
fs.mkdirSync(OUT, { recursive: true });
const routes = (process.argv[2] || "/,/app,/app/money,/app/payments,/app/payments/TXN-24081,/app/shield,/app/shield/golden-hour,/app/cases,/app/grow,/app/grow?tab=credit,/app/grow?tab=insurance,/app/me,/app/saathi,/console,/console/cases,/console/audit").split(",");
const which = process.argv[3] || "both";
const devices = [
  { n: "phone", vp: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true } },
  { n: "desk", vp: { width: 1440, height: 900, deviceScaleFactor: 1 } },
].filter((d) => which === "both" || d.n === which);
const full = process.env.FULL === "1";

const browser = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--no-sandbox"] });
for (const r of routes) {
  for (const d of devices) {
    const page = await browser.newPage();
    await page.setViewport(d.vp);
    const errs = [];
    page.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text().slice(0, 200)); });
    page.on("pageerror", (e) => errs.push("pageerror: " + String(e).slice(0, 200)));
    page.on("requestfailed", (q) => { if (!q.url().includes("8200")) errs.push("reqfail: " + q.url().slice(0, 120)); });
    await page.evaluateOnNewDocument(() => localStorage.setItem("sajag.onboarded", "1"));
    try { await page.goto(BASE + r, { waitUntil: "networkidle2", timeout: 30000 }); } catch (e) { errs.push("goto: " + e.message); }
    await new Promise((s) => setTimeout(s, 1800));
    const name = (r.replace(/^\//, "").replace(/[/?=&]/g, "_") || "landing") + "." + d.n + ".png";
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await page.screenshot({ path: path.join(OUT, name), fullPage: full });
    console.log(`${name}${overflow > 1 ? `  OVERFLOW-X ${overflow}px` : ""}${errs.length ? "\n   " + errs.join("\n   ") : ""}`);
    await page.close();
  }
}
await browser.close();
