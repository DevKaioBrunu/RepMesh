import { test, expect } from "@playwright/test";
import { localOnly, password } from "../../scripts/demo-utils.mjs";

for (const width of [1440, 360]) {
  test(`marca RepMesh em ${width}px`, async ({ page }) => {
    localOnly();
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page).toHaveTitle("RepMesh • Seu treino, em movimento");
    await expect(page.locator(".auth-story")).toHaveAttribute(
      "data-initial",
      "R",
    );
    await expect(page.locator(".brand")).toHaveText("RepMesh");
    await expect(page.getByText("Bem-vindo ao RepMesh")).toBeVisible();
    await page
      .getByLabel("E-mail", { exact: true })
      .fill("professor@atlas.example");
    await page.getByLabel("Senha", { exact: true }).fill(password!);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.locator(".topbar")).toBeVisible();
    await expect(page.locator("body")).toContainText("RepMesh");
    await page.goto("/exercicios");
    await expect(
      page.getByText("Biblioteca RepMesh", { exact: true }).first(),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
}
