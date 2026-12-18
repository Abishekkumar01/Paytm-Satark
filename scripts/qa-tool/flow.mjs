// End-to-end browser flow: chat with Saathi → rights → complaint read-back → yes → case; agent resolves → customer
// sees the update live. Screenshots into ../../qa/flow-*.png. Exit code 1 on any failed check.
import puppeteer from "puppeteer-core";
import path from "node:path";

const BASE = "http://localhost:3100", API = "http://localhost:8020/api";
const OUT = path.resolve(import.meta.dirname, "../../qa");
const ok = []; const check = (n, c, note = "") => { ok.push(c); console.log(`${c ? "PASS" : "FAIL"}  ${n}${note ? "   [" + note + "]" : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await fetch(API + "/demo/reset", { method: "POST" });
const browser = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
await page.evaluateOnNewDocument(() => { localStorage.setItem("sajag.onboarded", "1"); sessionStorage.clear(); });
await page.goto(BASE + "/app", { waitUntil: "networkidle2" });

async function say(text) {
  const box = await page.waitForSelector('textarea[placeholder^="Ask"], input[placeholder^="Ask"]', { timeout: 10000 });
  await box.click(); await box.type(text); await page.keyboard.press("Enter");
}
const bodyText = () => page.evaluate(() => document.body.innerText);

await say("My 2000 rupees payment to Sri Balaji failed");
await sleep(3500);
let t = await bodyText();
check("Saathi answered the failed-payment question", /RBI|debited|Sri Balaji/i.test(t));
check("voice/chat drove the screen to the payment", page.url().includes("/app/payments/TXN-24081"), page.url());
await page.screenshot({ path: path.join(OUT, "flow-1-rights.png") });

await say("Raise a complaint for it");
await sleep(3000);
t = await bodyText();
check("read-back before acting", /read it back|confirm|yes/i.test(t));
await page.screenshot({ path: path.join(OUT, "flow-2-readback.png") });
const clicked = await page.evaluate(() => {
  const b = [...document.querySelectorAll("button")].reverse().find((x) => /^(yes|confirm|yes, raise it|raise it)/i.test(x.innerText.trim()));
  if (b) { b.click(); return b.innerText.trim(); } return null;
});
if (!clicked) await say("yes");
await sleep(3500);
const cases = await (await fetch(API + "/cases", { headers: { "X-User-Id": "u_lakshmi" } })).json();
const created = cases.find((c) => c.id !== "BH-1038");
check("case created via Saathi", !!created, created?.id + " via " + (clicked ? "button " + clicked : "typed yes"));
await page.screenshot({ path: path.join(OUT, "flow-3-case.png") });

if (created) {
  await page.goto(BASE + "/app/cases/" + created.id, { waitUntil: "networkidle2" });
  await sleep(1200);
  for (const s of ["in_review", "resolved"]) {
    const r = await fetch(API + "/agent/cases/" + created.id, { method: "PATCH", headers: { "Content-Type": "application/json", "X-User-Id": "a_priya" },
      body: JSON.stringify({ status: s, note: "Reversal initiated with the remitter bank", resolution: s === "resolved" ? "₹2,000 reversed and ₹100 RBI compensation credited" : undefined }) });
    check(`agent moved case to ${s}`, r.ok, String(r.status));
    await sleep(2500);
  }
  t = await bodyText();
  check("customer screen updated live to Resolved (WebSocket)", /resolved/i.test(t));
  await page.screenshot({ path: path.join(OUT, "flow-4-resolved.png") });
  const txn = await (await fetch(API + "/transactions/TXN-24081", { headers: { "X-User-Id": "u_lakshmi" } })).json();
  check("payment marked reversed + compensation credited", txn.status === "reversed", txn.status);
}

const page2 = await browser.newPage(); await page2.setViewport({ width: 1440, height: 900 });
await page2.goto(BASE + "/console/cases", { waitUntil: "networkidle2" }); await sleep(1500);
await page2.screenshot({ path: path.join(OUT, "flow-5-console-queue.png") });
check("no uncaught page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
await browser.close();
console.log(`\n${ok.filter(Boolean).length}/${ok.length} passed`);
process.exit(ok.every(Boolean) ? 0 : 1);
