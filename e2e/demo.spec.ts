import { expect, test } from "@playwright/test";

const SCENARIOS = ["funnel", "importer", "contradiction", "funnel-sars-offline", "structuring", "banker-note", "crypto"];

test.beforeEach(async ({ page }, info) => {
  // The first-visit tour card covers the page; only the tour test should see it.
  if (!info.title.startsWith("tour")) await page.addInitScript(() => localStorage.setItem("tour-seen", "1"));
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  (page as unknown as { _errors: string[] })._errors = errors;
});

test.afterEach(async ({ page }) => {
  expect((page as unknown as { _errors: string[] })._errors).toEqual([]);
});

test("result shows immediately, replay plays, then shows a verified case file", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("disposition")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("scorecard").locator("[data-trap]")).toHaveCount(13);
  await expect(page.getByTestId("headline")).toBeVisible();
  const marks = await page.locator('[data-testid="trap-map"] svg:visible [data-mark]').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("data-mark")))].length);
  expect(marks).toBe(await page.getByTestId("scorecard").locator("[data-trap]").count());
  await expect(page.getByTestId("receipts")).toBeVisible();
  await page.getByTestId("play").click();
  await expect(page.locator('[data-kind="call"]').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("pending")).toBeVisible();
  await page.getByTestId("skip").click();
  await expect(page.getByTestId("disposition")).toBeVisible();
  await expect(page.locator('[data-kind="verify"]').last()).toContainText("accepted");
});

for (const id of SCENARIOS) {
  test(`case ${id}: every recorded run loads, verifies and is evaluated`, async ({ page, request }) => {
    const index: { scenario_id: string; model?: string }[] = await (await request.get("/runs/index.json")).json();
    const card = await (await request.get("/runs/scorecard.json")).json();
    const n = index.filter((x) => x.scenario_id === id && x.model === card.agents[0].id).length;
    await page.goto("/");
    if (n === 0) {
      await page.locator(`[data-scenario="${id}"]`).click();
      await expect(page.getByTestId("not-recorded")).toBeVisible();
      return;
    }
    await page.locator(`[data-scenario="${id}"]`).click();
    const runButtons = page.locator("[data-run]");
    if (n > 1) await expect(runButtons).toHaveCount(n, { timeout: 15_000 });
    for (let i = 0; i < n; i++) {
      if (n > 1) await runButtons.nth(i).click();
      await page.getByTestId("skip").click();
      await expect(page.getByTestId("disposition")).toBeVisible();
      await page.locator('[data-tab="checks"]').click();
      await expect(page.getByTestId("checks")).toBeVisible();
      await expect(page.locator("[data-check]").first()).toBeVisible();
      await page.locator('[data-tab="casefile"]').click();
    }
    if (n > 1) await runButtons.first().click();
    await page.getByTestId("skip").click();
    await expect(page.getByTestId("disposition")).toBeVisible();
  });
}

test("clicking a fact shows the source record with the quote highlighted", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("skip").click();
  await page.getByTestId("full-casefile").locator("summary").click();
  const factRow = page.locator("[data-claim-row]").first();
  await factRow.click();
  await expect(page.getByTestId("claim-drawer")).toBeVisible();
  await expect(page.getByTestId("verifier-reason")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("claim-drawer")).toBeHidden();
});

test("a calculation shows the transactions it was recomputed from", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("skip").click();
  await page.getByTestId("full-casefile").locator("summary").click();
  const calc = page.locator("[data-claim-row]").filter({ hasText: "Calc" }).first();
  await calc.click();
  await expect(page.getByTestId("claim-drawer").locator("table tbody tr").first()).toBeVisible();
  await expect(page.getByTestId("verifier-reason")).toContainText(/recomputed|recounted|claimed/);
});

test("system map counts lookups and shows the offline system", async ({ page, request }) => {
  const index: { scenario_id: string; model?: string }[] = await (await request.get("/runs/index.json")).json();
  const card = await (await request.get("/runs/scorecard.json")).json();
  const n = index.filter((x) => x.scenario_id === "funnel-sars-offline" && x.model === card.agents[0].id).length;
  test.skip(n === 0, "offline case not recorded yet");
  await page.goto("/");
  await page.locator('[data-scenario="funnel-sars-offline"]').click();
  if (n > 1) await expect(page.locator("[data-run]")).toHaveCount(n, { timeout: 15_000 });
  await page.getByTestId("skip").click();
  await expect(page.locator('g[data-system="prior_sars"] text').first()).toHaveText("×");
  await expect(page.getByTestId("variant-compare")).toBeVisible();
  const kycCalls = Number(await page.locator('g[data-system="kyc"]').getAttribute("data-calls"));
  expect(kycCalls).toBeGreaterThan(0);
});

test("switching agents loads that agent's runs", async ({ page, request }) => {
  const card = await (await request.get("/runs/scorecard.json")).json();
  await page.goto("/");
  for (const a of card.agents) {
    await page.locator(`[data-agent="${a.id}"]`).click();
    await expect(page.getByText(`${a.label} · real recorded run`)).toBeVisible({ timeout: 15_000 });
  }
});

test("a red scorecard cell opens the run where that agent broke", async ({ page, request }) => {
  const card = await (await request.get("/runs/scorecard.json")).json();
  let target: { agent: string; trap: string; scenario: string; run: number } | null = null;
  for (const t of card.traps)
    for (const a of card.agents) {
      const c = t.cells[a.id];
      if (!target && c.fails.length) target = { agent: a.id, trap: t.id, ...c.fails[0] };
    }
  test.skip(!target, "every agent passed every trap");
  const label = card.agents.find((a: { id: string }) => a.id === target!.agent).label;
  await page.goto("/");
  await page.locator(`[data-fail="${target!.agent}|${target!.trap}"]`).click();
  await expect(page.locator(`[data-agent="${target!.agent}"]`)).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(`[data-scenario="${target!.scenario}"]`)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText(`${label} · real recorded run`)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("checks")).toBeVisible();
  await expect(page.locator(`[data-check][data-pass="false"]`).first()).toBeVisible();
});

test("manual vs agent and dark mode", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("skip").click();
  await page.locator('[data-tab="manual"]').click();
  await expect(page.getByTestId("manual-vs-agent")).toContainText("about 3 hours");
  await page.getByRole("button", { name: "Toggle dark mode" }).click();
  const theme = await page.evaluate(() => document.documentElement.dataset.theme);
  expect(["dark", "light"]).toContain(theme);
});

test("no horizontal scroll", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("skip").click();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("page names no target company", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("headline")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/arva/i);
});

test("intro video is on the page and its file is served", async ({ page, request }) => {
  await page.goto("/");
  const v = page.getByTestId("intro-video");
  await expect(v).toBeVisible();
  const head = await request.get("/intro.mp4", { headers: { Range: "bytes=0-1023" } });
  expect([200, 206]).toContain(head.status());
  expect(head.headers()["content-type"]).toContain("video/mp4");
  await expect.poll(() => v.evaluate((e: HTMLVideoElement) => e.duration)).toBeGreaterThan(70);
});

test("tour: offered once, walks all steps, then stays dismissed", async ({ page }) => {
  await page.goto("/");
  const offer = page.getByTestId("tour-offer");
  await expect(offer).toBeVisible();
  await offer.getByRole("button", { name: "Take the tour" }).click();
  const pop = page.locator(".driver-popover");
  await expect(pop).toContainText("What this is");
  for (const title of ["The traps", "The scorecard", "The short version", "Watch a run", "That's it"]) {
    await pop.getByRole("button", { name: "Next" }).click();
    await expect(pop.locator(".driver-popover-title")).toHaveText(title);
  }
  await pop.getByRole("button", { name: "Done" }).click();
  await expect(pop).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("hero")).toBeVisible();
  await expect(offer).toHaveCount(0);
  await page.getByTestId("tour-button").click();
  await expect(pop).toContainText("What this is");
});
