const { chromium } = require("playwright");
const ck = require(process.argv[2]); const out = process.argv[3];
const T = new Date(Date.now() - 8 * 3600e3).toISOString().slice(0, 10);
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [], apis = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) errors.push(`${m.type()}: ${m.text()}`); });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("response", (r) => { if (/\/(api|profile)/.test(r.url())) apis.push(`${r.status()} ${r.request().method()} ${r.url().replace("http://localhost:3000", "")}`); });
  const step = async (name, fn) => { try { await fn(); console.log("PASS", name); } catch (e) { console.log("FAIL", name, e.message.split("\n")[0]); process.exitCode = 1; } await page.screenshot({ path: `${out}/${name}.png`, fullPage: true }); };

  await step("01-landing-logged-out", async () => { await page.goto("http://localhost:3000/"); await page.waitForLoadState("networkidle"); });
  await ctx.addCookies([{ name: "connect.sid", value: ck.value, domain: "localhost", path: "/" }]);
  // seed via the browser's own axios-backed UI later; seed one item via API for the calendar
  await step("02-dashboard", async () => { await page.goto("http://localhost:3000/dashboard"); await page.waitForLoadState("networkidle"); await page.getByText(/Browser Tester|Kitchen|expir/i).first().waitFor({ timeout: 5000 }); });
  await step("03-kitchen-add-item", async () => {
    await page.goto("http://localhost:3000/dashboard"); await page.waitForLoadState("networkidle");
    await page.locator("#ingredient_name").fill("Kimchi");
    await page.getByRole("button", { name: "1 week" }).click();
    await page.getByRole("button", { name: "Add to kitchen" }).click();
    await page.waitForResponse((r) => r.url().endsWith("/api/ingredient") && r.request().method() === "POST" && r.status() === 201, { timeout: 5000 });
    await page.goto("http://localhost:3000/kitchen"); await page.waitForLoadState("networkidle");
    await page.getByText("Kimchi").first().waitFor({ timeout: 5000 });
  });
  await step("04-shopping-add", async () => {
    await page.goto("http://localhost:3000/shopping"); await page.waitForLoadState("networkidle");
    const input = page.locator("input[type=text], input:not([type])").first(); await input.fill("Eggs");
    await input.press("Enter"); await page.getByText("Eggs").first().waitFor({ timeout: 5000 });
  });
  await step("05-recipes-search", async () => {
    await page.goto("http://localhost:3000/recipes"); await page.waitForLoadState("networkidle");
    await page.getByPlaceholder(/ratatouille/).fill("kimchi fried rice");
    await page.getByRole("button", { name: /find|search|recipes/i }).last().click();
    await page.getByText("Mock Chicken Dish 1").first().waitFor({ timeout: 10000 });
  });
  await step("06a-recipes-add-missing-to-shopping", async () => {
    const wait = page.waitForResponse((r) => r.url().endsWith("/api/shopping/bulk") && r.status() === 201, { timeout: 5000 });
    await page.getByRole("button", { name: /missing to shopping list/ }).first().click(); await wait;
    await page.getByText("Added to shopping list").first().waitFor({ timeout: 5000 });
  });
  await step("06b-recipes-add-to-calendar", async () => {
    await page.getByRole("button", { name: /Add to calendar/ }).first().click();
    const d = new Date(Date.now() + 3 * 86400e3).toISOString().slice(0, 10);
    await page.locator('input[type="date"]').first().fill(d);
    const wait = page.waitForResponse((r) => r.url().endsWith("/api/meals") && r.request().method() === "POST" && r.status() === 201, { timeout: 5000 });
    await page.getByRole("button", { name: "Add", exact: true }).first().click(); await wait;
  });
  await step("07-calendar-sweetalert-remove", async () => {
    const r = await page.request.post("http://localhost:3000/api/meals", { data: { date: new Date(Date.now() + 2 * 86400e3).toISOString().slice(0, 10), local_date: T, recipe: { provider: "ai", title: "Calendar Test Meal", ingredients: [{ name: "rice", amount: "1 cup" }], steps: ["Cook."] } } });
    if (r.status() !== 201) throw new Error("seed meal " + r.status());
    await page.goto("http://localhost:3000/calendar"); await page.waitForLoadState("networkidle");
    await page.locator(".fc-event", { hasText: "Calendar Test" }).first().click();
    await page.locator(".swal2-popup").waitFor({ timeout: 5000 }); await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/07a-sweetalert-open.png` });
    await page.getByRole("button", { name: "Remove from calendar" }).click();
    await page.locator(".swal2-popup").waitFor({ state: "detached", timeout: 5000 });
    await page.locator(".fc-event", { hasText: "Calendar Test" }).waitFor({ state: "detached", timeout: 5000 });
  });
  await step("08-settings-celiac", async () => {
    await page.goto("http://localhost:3000/settings"); await page.waitForLoadState("networkidle");
    const box = page.locator("#celiac-mode"); await box.click(); await page.waitForTimeout(800);
    const me = await (await page.request.get("http://localhost:3000/profile")).json(); if (!me.celiac_mode) throw new Error("celiac_mode not saved");
  });
  await step("09-scan-page", async () => { await page.goto("http://localhost:3000/scan"); await page.waitForLoadState("networkidle"); await page.getByText(/receipt/i).first().waitFor(); });
  console.log("API calls:\n  " + [...new Set(apis)].join("\n  "));
  console.log("Console errors/warnings:\n  " + (errors.join("\n  ") || "(none)"));
  await browser.close();
})();
