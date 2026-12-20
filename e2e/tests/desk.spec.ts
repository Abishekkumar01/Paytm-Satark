import { test, expect, type Page } from "@playwright/test";

const DESKS: Record<string, { name: string; dash: string[] }> = {
  merchant: { name: "Merchant", dash: ["Today's money", "Failed payments", "My complaints", "Scam check", "Savings goal"] },
  l1: { name: "Customer Care Officer", dash: ["My queue", "Promise clock"] },
  l2: { name: "Grievance Redressal Officer", dash: ["Escalations", "Past promise"] },
  nodal: { name: "Nodal Officer", dash: ["RBI clock", "Open cases"] },
  risk: { name: "Fraud Prevention Officer", dash: ["Fraud alerts", "Scam trends", "Fraud map"] },
  field: { name: "Field Officer", dash: ["My beat", "Soundbox health"] },
  ops: { name: "Chief Secretary", dash: ["Karnataka map", "Bengaluru vs Mysuru", "TAT trend", "Top reasons"] },
};
const GENERIC = /I am with you|did not quite get that|could not find that payment|could you say that once more/i;
const caption = (p: Page) => p.locator("main .mx-2.mb-2 p").first();
// read Meera's line without waiting for it to exist (there is none before the first answer)
const capText = (p: Page) => p.evaluate(() => (document.querySelector("main .mx-2.mb-2 p")?.textContent || "").trim());
const side = (p: Page, name: string) => p.locator("aside button").filter({ hasText: new RegExp(`^${name.replace(/[’']/g, ".")}`) }).first();

function watchErrors(page: Page) {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/microphone|getUserMedia|NotAllowed|voice|websocket|ws:|8244|8270|8200|Failed to load resource/i.test(m.text())) errs.push(m.text()); });
  return errs;
}

async function askAndWait(page: Page, click: () => Promise<void>) {
  const before = await capText(page);
  const t0 = Date.now();
  await click();
  await expect.poll(() => capText(page), { timeout: 8000 }).not.toBe(before);
  await expect.poll(() => capText(page), { timeout: 8000 }).not.toBe("");
  return Date.now() - t0;
}

test("home, customer app and support console open", async ({ page }) => {
  const errs = watchErrors(page);
  for (const path of ["/", "/app", "/console"]) {
    const r = await page.goto(path);
    expect(r?.status(), path).toBeLessThan(400);
    await expect(page.locator("body")).not.toContainText(/Application error|Unhandled Runtime Error/);
  }
  expect(errs).toEqual([]);
});

for (const [key, d] of Object.entries(DESKS)) {
  test(`${d.name}: desk loads, every dashboard answers fast, Overview returns to the board`, async ({ page }) => {
    const errs = watchErrors(page);
    await page.goto(`/desk?role=${key}`);
    await expect(page.locator("main h1")).toContainText(key === "merchant" ? "Rekha" : d.name, { timeout: 15_000 });
    for (const label of d.dash) {
      const ms = await askAndWait(page, () => side(page, label).click());
      const text = await capText(page);
      expect(text, `${label} gave a generic answer`).not.toMatch(GENERIC);
      expect(ms, `${label} took ${ms} ms`).toBeLessThan(3000);
    }
    await side(page, "Overview").click();
    await expect(page.getByText("Meera found this")).toHaveCount(0);
    await expect(page.getByText(/Could not load this desk/)).toHaveCount(0);
    expect(errs).toEqual([]);
  });
}

test("switching desks: board first, then Meera's greeting, in under 3 seconds", async ({ page }) => {
  await page.goto("/desk?role=merchant");
  await expect(page.locator("main h1")).toContainText("Rekha");
  for (const key of ["l1", "nodal", "risk", "ops", "merchant"]) {
    const d = DESKS[key];
    const t0 = Date.now();
    await page.locator("aside button").filter({ hasText: d.name }).first().click();
    await expect(page.locator("main h1")).toContainText(key === "merchant" ? "Rekha" : d.name, { timeout: 5000 });
    const boardMs = Date.now() - t0;
    await expect(caption(page)).toContainText(/Hello/, { timeout: 6000 });
    expect(boardMs, `${d.name} board took ${boardMs} ms`).toBeLessThan(3000);
  }
});

test("New conversation clears the chat and keeps the desk", async ({ page }) => {
  await page.goto("/desk?role=ops");
  await expect(page.locator("main h1")).toContainText("Chief Secretary");
  await askAndWait(page, () => side(page, "TAT trend").click());
  await page.getByRole("button", { name: /New conversation/ }).click();
  await expect(caption(page)).toHaveCount(0);
  await expect(page.locator("main h1")).toContainText("Chief Secretary");
});

test("merchant guide: shows under the answer, its questions work, and the guide sheet opens on the right tab", async ({ page }) => {
  await page.goto("/desk?role=merchant");
  await expect(page.locator("main h1")).toContainText("Rekha");
  await askAndWait(page, () => side(page, "Failed payments").click());
  await expect(page.getByText("How this helps you").first()).toBeVisible();
  await expect(page.getByText("Why it matters:").first()).toBeVisible();
  // same payment, so the answer can repeat the line above: check what it says, not that it changed
  await page.getByRole("button", { name: /How much compensation am I owed/ }).first().click();
  await expect(caption(page)).toContainText(/Sri\s+Balaji/);
  await expect(caption(page)).toContainText(/owed|compensation|₹100/);
  await page.getByRole("button", { name: /How to use this desk/ }).click();
  await expect(page.getByRole("button", { name: "Failed payments" }).last()).toHaveClass(/bg-\[#002E6E\]/);
  for (const tab of ["Today's money", "My complaints", "Scam check", "Savings goal"]) {
    await page.locator(".fixed button").filter({ hasText: tab }).first().click();
    await expect(page.locator(".fixed h3")).toHaveText(tab);
  }
  await page.getByRole("button", { name: "Close guide" }).click();
  await expect(page.getByText("How to use this desk").nth(1)).toHaveCount(0);
});

test("every staff desk has a guide whose first question is answered", async ({ page }) => {
  for (const key of ["l1", "l2", "nodal", "risk", "field", "ops"]) {
    await page.goto(`/desk?role=${key}`);
    await expect(page.locator("main h1")).toContainText(DESKS[key].name, { timeout: 15_000 });
    await page.getByRole("button", { name: /How to use this desk/ }).click();
    await expect(page.locator(".fixed h3")).toContainText(DESKS[key].name);
    const q = page.locator(".fixed button").filter({ hasText: "“" }).first();
    await askAndWait(page, () => q.click());
    expect(await capText(page)).not.toMatch(GENERIC);
  }
});

test("voice screen: controls in order, desk menu lists every desk", async ({ page }) => {
  await page.goto("/desk?role=merchant");
  await expect(page.locator("main h1")).toContainText("Rekha");
  await page.locator('button[title^="Talk to Meera"]').click();
  const mic = page.getByRole("button", { name: "Your microphone" });
  const voice = page.getByRole("button", { name: "Meera's voice" });
  const stop = page.getByRole("button", { name: "Stop Meera's answer" });
  await expect(mic).toBeVisible(); await expect(voice).toBeVisible(); await expect(stop).toBeVisible();
  const [a, b, c] = await Promise.all([mic.boundingBox(), voice.boundingBox(), stop.boundingBox()]);
  expect(a!.x).toBeLessThan(b!.x); expect(b!.x).toBeLessThan(c!.x); // My mic, Meera's voice, Stop answer
  await voice.click();
  await expect(page.getByText("Meera muted")).toBeVisible();
  await voice.click();
  await page.locator('button[aria-haspopup="listbox"]').click();
  for (const d of Object.values(DESKS)) await expect(page.getByRole("option").filter({ hasText: d.name }).first()).toBeVisible();
});

test("paid twice: board alert, sidebar button and guide; nothing is raised without a yes", async ({ page }) => {
  await page.goto("/desk?role=merchant");
  await expect(page.locator("main h1")).toContainText("Rekha");
  await expect(page.getByText("Paid twice?").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Kaveri Gas Agency, \d+ min apart/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Return ₹180/ })).toBeVisible();
  await askAndWait(page, () => page.getByRole("button", { name: "Get it back" }).click());
  expect(await capText(page)).toMatch(/twice/);
  await expect(page.getByText("Paid twice? Ask for one back")).toBeVisible();
  await expect(page.getByText(/UTR \d+/).first()).toBeVisible();
  await expect(page.getByText("How this helps you").first()).toBeVisible();
  await askAndWait(page, () => page.getByRole("button", { name: "No", exact: true }).first().click());
  // sidebar entry finds it again: the "no" raised nothing
  await askAndWait(page, () => page.getByRole("button", { name: "Paid twice?" }).click());
  expect(await capText(page)).toMatch(/Kaveri Gas Agency|twice/);
});
