import { test, expect } from "@playwright/test";

const base = {
  mode: "reps",
  sets: 3,
  repsMin: 8,
  repsMax: 12,
  seconds: 0,
  load: null,
  rest: 60,
  notes: "",
  muscle: "Peito",
  equipment: "Barra",
};
const exercises = [
  {
    ...base,
    id: "prescription-1",
    exerciseId: "exercise-1",
    name: "Movimento com vídeo",
    instructions: "",
    mediaUrl: "https://youtu.be/abcdefghijk",
  },
  {
    ...base,
    id: "prescription-2",
    exerciseId: "exercise-2",
    name: "Movimento sem vídeo",
    instructions: "Faça com controle.",
    mediaUrl: null,
  },
  {
    ...base,
    id: "prescription-3",
    exerciseId: "exercise-3",
    name: "Movimento com outro link",
    instructions: "",
    mediaUrl: "https://example.com/video",
  },
];
const bundle = {
  profile: { id: "student-fixture", name: "Aluno fictício", role: "student" },
  photoVersion: null,
  relationships: [],
  exercises: [],
  plans: [],
  logs: [],
  studentPlans: [],
  teachers: [],
  sessions: [
    {
      id: "session-fixture",
      version_id: "version-fixture",
      division_id: "division-fixture",
      status: "in_progress",
      started_at: "2026-12-11T12:00:00Z",
      rest_ends_at: null,
    },
  ],
  versions: [
    {
      id: "version-fixture",
      snapshot: {
        title: "Treino fictício",
        divisions: [{ id: "division-fixture", name: "A", days: [], exercises }],
      },
    },
  ],
};

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 360, height: 800 },
]) {
  test(`demonstração opcional na ficha ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.route("**/api/data", (route) => route.fulfill({ json: bundle }));
    await page.route("https://www.youtube-nocookie.com/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<p>Player simulado</p>",
      }),
    );
    await page.goto("/sessao/session-fixture");
    await expect(
      page.getByRole("heading", { name: "Movimento com vídeo" }),
    ).toBeVisible();
    await page.locator(".movement-guide summary").focus();
    await page.keyboard.press("Enter");
    const player = page.locator(
      'iframe[title="Demonstração: Movimento com vídeo"]',
    );
    await expect(player).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Abrir vídeo no YouTube" }),
    ).toHaveAttribute("href", "https://youtu.be/abcdefghijk");
    await page.getByRole("button", { name: "Ver demonstração" }).click();
    await expect(player).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/abcdefghijk",
    );
    if (viewport.width === 360)
      await page.screenshot({ path: "/tmp/repmesh-video-mobile.png" });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.locator(".movement-guide summary").click();
    await expect(player).toHaveCount(0);
    await page.locator(".movement-guide summary").click();
    await page.getByRole("button", { name: "Ver demonstração" }).click();
    await expect(player).toHaveCount(1);
    await page
      .locator(".workout-checklist button")
      .filter({ hasText: "Movimento sem vídeo" })
      .click();
    await expect(player).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Ver demonstração" }),
    ).toHaveCount(0);
    await page
      .locator(".workout-checklist button")
      .filter({ hasText: "Movimento com outro link" })
      .click();
    await page.locator(".movement-guide summary").click();
    await expect(
      page.getByRole("link", { name: "Ver demonstração" }),
    ).toHaveAttribute("href", "https://example.com/video");
    await expect(page.locator("iframe")).toHaveCount(0);
  });
}
