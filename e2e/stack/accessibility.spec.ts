import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openDemoPatient } from "./stack";

/**
 * Automated accessibility checks with axe-core, against WCAG 2.2 A and AA, on every page, in
 * light and dark mode. Any violation fails. This finds what a tool can find (contrast, names,
 * roles, structure); docs/ACCESSIBILITY.md records the manual checks as well.
 */
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function audit(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const report = violations.map((v) => `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.map((n) => n.target.join(" ")).join("\n  ")}`);
  expect(report, report.join("\n")).toEqual([]);
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`${colorScheme} mode`, () => {
    test.use({ colorScheme });

    test("launch page", async ({ page }) => {
      await page.goto("/launch.html");
      await page.getByRole("button", { name: "Launch" }).waitFor();
      await audit(page);
    });

    test("kidney dashboard (Mr. Mensah: every panel, with warnings)", async ({ page }) => {
      await openDemoPatient(page, "kidney-mensah");
      await page.getByRole("region", { name: "Medication review" }).waitFor();
      await audit(page);
    });

    test("kidney dashboard (Mr. Silva: calculated eGFR, dose guidance)", async ({ page }) => {
      await openDemoPatient(page, "kidney-silva");
      await page.getByRole("region", { name: "Medication review" }).waitFor();
      await audit(page);
    });

    test("review list", async ({ page }) => {
      await page.goto("/population.html");
      await page.getByRole("table").waitFor({ timeout: 30_000 });
      await audit(page);
    });
  });
}

test("the launch page works from the keyboard alone", async ({ page }) => {
  await page.goto("/launch.html");
  await page.getByRole("button", { name: "Launch" }).waitFor();
  // Tab into the server choice, move with the arrow keys, reach the Launch button.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("radio").first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("radio").nth(1)).toBeChecked();
  for (let i = 0; i < 5 && !(await page.getByRole("button", { name: "Launch" }).evaluate((b) => b === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(page.getByRole("button", { name: "Launch" })).toBeFocused();
  // A visible focus indicator.
  const outline = await page.getByRole("button", { name: "Launch" }).evaluate((b) => getComputedStyle(b).outlineStyle);
  expect(outline).not.toBe("none");
});

test.describe("reflow at 320 CSS pixels (WCAG 1.4.10)", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  async function expectNoSidewaysScroll(page: Page) {
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
    expect(scrollWidth, "page scrolls sideways").toBeLessThanOrEqual(clientWidth);
  }

  test("launch page", async ({ page }) => {
    await page.goto("/launch.html");
    await page.getByRole("button", { name: "Launch" }).waitFor();
    await expectNoSidewaysScroll(page);
  });

  test("kidney dashboard: tables scroll in their own box", async ({ page }) => {
    await openDemoPatient(page, "kidney-mensah");
    await page.getByRole("region", { name: "Medication review" }).waitFor();
    await expectNoSidewaysScroll(page);
    await expect(page.getByRole("region", { name: "Kidney function results" })).toBeVisible();
  });

  test("review list", async ({ page }) => {
    await page.goto("/population.html");
    await page.getByRole("table").waitFor({ timeout: 30_000 });
    await expectNoSidewaysScroll(page);
  });
});
