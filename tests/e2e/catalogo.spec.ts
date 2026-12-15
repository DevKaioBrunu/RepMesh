import { test, expect } from "@playwright/test";
import { localOnly, password } from "../../scripts/demo-utils.mjs";

test("biblioteca consulta API, filtra e se recupera de erro em desktop e celular", async ({
  page,
  request,
  browser,
}) => {
  localOnly();
  const anonymous = await request.get("/api/exercises/search");
  expect(anonymous.status()).toBe(401);
  await page.goto("/");
  await page
    .getByLabel("E-mail", { exact: true })
    .fill("professor@atlas.example");
  await page.getByLabel("Senha", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.locator(".topbar")).toBeVisible();
  await page.goto("/exercicios");
  await expect(
    page.getByRole("heading", { name: "Biblioteca de exercícios" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Próxima" })).toBeVisible();
  await page.getByRole("button", { name: "Próxima" }).click();
  await expect(page.getByText(/Página 2 de/)).toBeVisible();
  await page
    .getByLabel("Buscar exercício", { exact: true })
    .fill("supino reto");
  await expect(
    page.getByRole("heading", { name: "Supino reto com barra" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Supino reto com halteres" }),
  ).toBeVisible();
  await page.screenshot({
    path: "/tmp/repmesh-catalogo-desktop.png",
    fullPage: true,
  });
  const api = await page.request.get("/api/exercises/search?query=triceps");
  expect(api.status()).toBe(200);
  const apiData = await api.json();
  expect(
    apiData.items.some((x: { name: string }) => x.name.includes("Tríceps")),
  ).toBe(true);
  const globalId = apiData.items.find(
    (x: { owner_id: string | null }) => !x.owner_id,
  ).id;
  const forbidden = await page.request.post("/api/exercises/save", {
    headers: { origin: new URL(page.url()).origin },
    data: {
      id: globalId,
      name: "Tentativa fictícia",
      muscle: "Peito",
      equipment: "Barra",
    },
  });
  expect(forbidden.status()).toBe(400);
  const own = await page.request.post("/api/exercises/save", {
    headers: { origin: new URL(page.url()).origin },
    data: {
      id: null,
      name: "Exercício privado de teste",
      muscle: "Peito",
      equipment: "Barra",
    },
  });
  expect(own.status()).toBe(200);
  const ownId = (await own.json()).data;
  try {
    const context = await browser.newContext();
    const other = await context.newPage();
    await other.goto("/");
    await other
      .getByLabel("E-mail", { exact: true })
      .fill("outro-professor@atlas.example");
    await other.getByLabel("Senha", { exact: true }).fill(password!);
    await other.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(other.locator(".topbar")).toBeVisible();
    const hidden = await other.request.get(
      "/api/exercises/search?query=Exerc%C3%ADcio%20privado%20de%20teste",
    );
    expect((await hidden.json()).total).toBe(0);
    const forbiddenOwn = await other.request.post("/api/exercises/save", {
      headers: { origin: new URL(other.url()).origin },
      data: {
        id: ownId,
        name: "Tentativa fictícia",
        muscle: "Peito",
        equipment: "Barra",
      },
    });
    expect(forbiddenOwn.status()).toBe(400);
    await context.close();
  } finally {
    const removed = await page.request.post("/api/exercises/remove", {
      headers: { origin: new URL(page.url()).origin },
      data: { id: ownId, delete: true },
    });
    expect(removed.status()).toBe(200);
  }
  expect(
    (await page.request.get("/api/exercises/search?page=0")).status(),
  ).toBe(400);
  await page.getByLabel("Buscar exercício", { exact: true }).fill("triceps");
  await expect(
    page.getByRole("heading", { name: "Tríceps na polia", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Supino reto com barra" }),
  ).not.toBeVisible();
  await page
    .getByLabel("Buscar exercício", { exact: true })
    .fill("não existe movimento");
  await expect(page.getByText("Nenhum movimento encontrado")).toBeVisible();
  await page.route("**/api/exercises/search?**", (route) => route.abort());
  await page.getByLabel("Buscar exercício", { exact: true }).fill("supino");
  await expect(
    page.getByRole("button", { name: "Tentar novamente" }),
  ).toBeVisible();
  await page.unroute("**/api/exercises/search?**");
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(
    page.getByRole("heading", { name: "Supino reto com barra" }),
  ).toBeVisible();
  await page.route("**/api/exercises/search?query=atrasado*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.fulfill({ status: 500, body: "{}" }).catch(() => {});
  });
  const delayed = page.waitForRequest((request) =>
    request.url().includes("query=atrasado"),
  );
  await page.getByLabel("Buscar exercício", { exact: true }).fill("atrasado");
  await delayed;
  await page.getByLabel("Buscar exercício", { exact: true }).fill("supino");
  await expect(
    page.getByRole("heading", { name: "Supino reto com barra" }),
  ).toBeVisible();
  await page.waitForTimeout(800);
  await expect(
    page.getByRole("button", { name: "Tentar novamente" }),
  ).not.toBeVisible();
  await page.unroute("**/api/exercises/search?query=atrasado*");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.screenshot({
    path: "/tmp/repmesh-catalogo-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByLabel("Buscar exercício", { exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Grupo muscular")).toBeFocused();
  await page
    .getByRole("button", { name: "Ver e personalizar" })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page
    .getByRole("button", { name: "Ver e personalizar" })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Nome", { exact: true })
    .fill("Cópia fictícia de teste");
  const saving = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/exercises/save") &&
      response.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "Salvar exercício" }).click();
  const saved = await saving;
  expect(saved.status()).toBe(200);
  const copyId = (await saved.json()).data;
  try {
    await expect(dialog).not.toBeVisible();
    await page
      .getByLabel("Buscar exercício", { exact: true })
      .fill("Cópia fictícia de teste");
    await expect(
      page.getByRole("heading", { name: "Cópia fictícia de teste" }),
    ).toBeVisible();
  } finally {
    const removed = await page.request.post("/api/exercises/remove", {
      headers: { origin: new URL(page.url()).origin },
      data: { id: copyId, delete: true },
    });
    expect(removed.status()).toBe(200);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/modelos/nova");
  await page.getByLabel("Buscar na biblioteca").fill("Supino reto com halteres");
  const addedExercise = page
    .locator(".library-item")
    .filter({ hasText: "Supino reto com halteres" });
  await expect(addedExercise).toBeVisible();
  await addedExercise.locator("input").check();
  await page.getByRole("button", { name: /Adicionar \(/ }).click();
  await expect(page.locator(".prescription-row")).toContainText(
    "Supino reto com halteres",
  );
});

test("editor conserva seleção entre páginas e filtros", async ({ page }) => {
  localOnly();
  await page.goto("/");
  await page.getByLabel("E-mail", { exact: true }).fill("professor@atlas.example");
  await page.getByLabel("Senha", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.locator(".topbar")).toBeVisible();
  await page.goto("/modelos/nova");
  await page.getByLabel("Título da ficha", { exact: true }).fill("Modelo paginado de teste");
  const panel = page.locator(".library-panel");
  await expect(panel.getByText(/Página 1 de/)).toBeVisible();
  const first = panel.locator(".library-item").first();
  const firstName = await first.locator("strong").innerText();
  await first.locator("input").check();
  await panel.getByRole("button", { name: "Próxima" }).click();
  await expect(panel.getByText(/Página 2 de/)).toBeVisible();
  await expect(panel.getByRole("status")).toHaveCount(0);
  const second = panel.locator(".library-item").first();
  const secondName = await second.locator("strong").innerText();
  await second.locator("input").check();
  await panel.getByLabel("Buscar na biblioteca").fill(firstName);
  await expect(panel.getByRole("button", { name: "Adicionar (2)" })).toBeVisible();
  await panel.getByRole("button", { name: "Adicionar (2)" }).click();
  await expect(page.locator(".prescription-row-head").filter({ hasText: firstName }).first()).toBeVisible();
  await expect(page.locator(".prescription-row-head").filter({ hasText: secondName }).first()).toBeVisible();
  const saving = page.waitForResponse((r) => r.url().endsWith("/api/plans/save"));
  await page.getByRole("button", { name: "Salvar rascunho", exact: true }).click();
  expect((await saving).ok()).toBeTruthy();
  await expect(page.locator(".save-state")).toContainText("Rascunho salvo");
  await page.reload();
  await expect(page.locator(".prescription-row-head").filter({ hasText: firstName }).first()).toBeVisible();
  await expect(page.locator(".prescription-row-head").filter({ hasText: secondName }).first()).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: "Adicionar exercícios", exact: true }).click();
  await expect(panel.getByLabel("Buscar na biblioteca")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await panel.getByLabel("Buscar na biblioteca").focus();
  await page.keyboard.type("supino");
  await expect(panel.locator(".library-item").first()).toBeVisible();
  await page.screenshot({ path: "/tmp/repmesh-editor-catalogo-mobile.png" });
  const own = await page.request.post("/api/exercises/save", {
    headers: { origin: new URL(page.url()).origin },
    data: { id: null, name: "Movimento próprio paginado fictício", muscle: "Peito", equipment: "Barra" },
  });
  expect(own.ok()).toBeTruthy();
  const ownId = (await own.json()).data;
  try {
    await panel.getByLabel("Buscar na biblioteca").fill("Movimento próprio paginado fictício");
    const ownItem = panel.locator(".library-item").filter({ hasText: "Movimento próprio paginado fictício" });
    await expect(ownItem).toBeVisible();
    await ownItem.locator("input").check();
    await expect(panel.getByRole("button", { name: "Adicionar (1)" })).toBeEnabled();
  } finally {
    const removed = await page.request.post("/api/exercises/remove", {
      headers: { origin: new URL(page.url()).origin }, data: { id: ownId, delete: true },
    });
    expect(removed.ok()).toBeTruthy();
  }
});
