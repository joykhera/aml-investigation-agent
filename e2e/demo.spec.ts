import { expect, test } from "@playwright/test";

const SCENARIOS = ["funnel", "importer", "contradiction", "funnel-sars-offline"];
const EXPECTED: Record<string, RegExp> = {
  funnel: /Escalate/,
  importer: /Close/,
  contradiction: /Request more information/,
  "funnel-sars-offline": /Escalate|Request more information/,
};

test.beforeEach(async ({ page }) => {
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
  await expect(page.getByTestId("disposition")).toHaveText(EXPECTED.funnel, { timeout: 15_000 });
  await expect(page.getByTestId("note")).toContainText("pattern matching");
  await expect(page.getByTestId("walkthrough").locator("li")).toHaveCount(5);
  await expect(page.getByTestId("decisions")).toBeVisible();
  await page.getByTestId("play").click();
  await expect(page.locator('[data-kind="call"]').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("pending")).toBeVisible();
  await page.getByTestId("skip").click();
  await expect(page.getByTestId("disposition")).toHaveText(EXPECTED.funnel);
  await expect(page.locator('[data-kind="verify"]').last()).toContainText("accepted");
});

for (const id of SCENARIOS) {
  test(`case ${id}: every recorded run loads, verifies and is evaluated`, async ({ page, request }) => {
    const index: { scenario_id: string }[] = await (await request.get("/runs/index.json")).json();
    const n = index.filter((x) => x.scenario_id === id).length;
    await page.goto("/");
    if (n === 0) {
      await page.locator(`[data-scenario="${id}"]`).click();
      await expect(page.getByTestId("not-recorded")).toBeVisible();
      return;
    }
    await page.locator(`[data-scenario="${id}"]`).click();
    const runButtons = page.locator("[data-run]");
    await expect(runButtons).toHaveCount(n, { timeout: 15_000 });
    for (let i = 0; i < n; i++) {
      await runButtons.nth(i).click();
      await page.getByTestId("skip").click();
      await expect(page.getByTestId("disposition")).toBeVisible();
      await page.locator('[data-tab="checks"]').click();
      await expect(page.getByTestId("checks")).toBeVisible();
      await expect(page.locator("[data-check]").first()).toBeVisible();
      await page.locator('[data-tab="casefile"]').click();
    }
    await runButtons.first().click();
    await page.getByTestId("skip").click();
    await expect(page.getByTestId("disposition")).toHaveText(EXPECTED[id]);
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
  const index: { scenario_id: string }[] = await (await request.get("/runs/index.json")).json();
  test.skip(!index.some((x) => x.scenario_id === "funnel-sars-offline"), "offline case not recorded yet");
  await page.goto("/");
  await page.locator('[data-scenario="funnel-sars-offline"]').click();
  await expect(page.locator("[data-run]")).toHaveCount(3, { timeout: 15_000 });
  await page.getByTestId("skip").click();
  await expect(page.locator('g[data-system="prior_sars"] text').first()).toHaveText("×");
  await expect(page.getByTestId("variant-compare")).toBeVisible();
  const kycCalls = Number(await page.locator('g[data-system="kyc"]').getAttribute("data-calls"));
  expect(kycCalls).toBeGreaterThan(0);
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
