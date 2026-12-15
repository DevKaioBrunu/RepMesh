import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import {
  admin,
  fakeCPF,
  localOnly,
  password,
} from "../../scripts/demo-utils.mjs";

test("foto privada persiste, pode ser substituída e removida", async ({
  browser,
}) => {
  localOnly();
  const service = admin();
  const email = `photo-${randomUUID()}@atlas.example`;
  const created = await service.auth.admin.createUser({
    email,
    password: password!,
    email_confirm: true,
    user_metadata: { name: "Professor fictício" },
  });
  expect(created.error).toBeNull();
  const teacherId = created.data.user!.id;
  expect(
    (
      await service
        .from("profiles")
        .update({ role: "teacher" })
        .eq("id", teacherId)
    ).error,
  ).toBeNull();
  const teacher = await browser.newContext();
  const tp = await teacher.newPage();
  await tp.goto("/");
  await tp.getByLabel("E-mail", { exact: true }).fill(email);
  await tp.getByLabel("Senha", { exact: true }).fill(password!);
  await tp.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(tp.locator(".topbar")).toBeVisible();
  const cpf = fakeCPF(
    String(Math.floor(100000000 + Math.random() * 899999999)),
  );
  const registration = await tp.evaluate(async (cpf) => {
    const r = await fetch("/api/students/direct", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Aluno fictício",
        cpf,
        objective: "",
        level: "Iniciante",
      }),
    });
    return { status: r.status, body: await r.json() };
  }, cpf);
  expect(registration.status).toBe(200);
  const student = await browser.newContext({
    viewport: { width: 360, height: 800 },
  });
  const page = await student.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "Sou aluno" }).click();
  await page.getByLabel("CPF", { exact: true }).fill(cpf);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.locator(".topbar")).toBeVisible();
  await page.goto("/perfil");
  await page.getByLabel("Nome", { exact: true }).fill("Nome pessoal fictício");
  await page.getByRole("button", { name: "Salvar perfil" }).click();
  await expect(
    page.getByRole("heading", { name: "Nome pessoal fictício" }),
  ).toBeVisible();
  const updated = await tp.evaluate(
    async (id) =>
      (
        await fetch("/api/students/update", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id,
            name: "Nome do vínculo",
            objective: "",
            level: "Iniciante",
          }),
        })
      ).status,
    registration.body.data,
  );
  expect(updated).toBe(200);
  const input = page.getByLabel("Escolher foto");
  await input.setInputFiles({
    name: "invalida.png",
    mimeType: "image/png",
    buffer: Buffer.from("texto"),
  });
  await expect(
    page.getByRole("alert").filter({ hasText: "imagem" }),
  ).toBeVisible();
  await input.setInputFiles({
    name: "grande.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(2 * 1024 * 1024 + 1),
  });
  await expect(
    page.getByRole("alert").filter({ hasText: "2 MB" }),
  ).toBeVisible();
  const png = await sharp({
    create: { width: 30, height: 30, channels: 3, background: "#35a630" },
  })
    .png()
    .toBuffer();
  await input.setInputFiles({
    name: "foto.png",
    mimeType: "image/png",
    buffer: png,
  });
  await expect(
    page.getByRole("button", { name: "Remover foto" }),
  ).toBeVisible();
  await expect(page.locator(".topbar img[src*='/api/photo']")).toBeVisible();
  const first = await page.evaluate(async () =>
    Array.from(new Uint8Array(await (await fetch("/api/photo")).arrayBuffer())),
  );
  await page.reload();
  await expect(page.locator(".topbar img[src*='/api/photo']")).toBeVisible();
  const replacement = await sharp({
    create: { width: 30, height: 30, channels: 3, background: "#1376d2" },
  })
    .jpeg()
    .toBuffer();
  await input.setInputFiles({
    name: "foto.jpg",
    mimeType: "image/jpeg",
    buffer: replacement,
  });
  await expect
    .poll(async () =>
      page.evaluate(async () =>
        Array.from(
          new Uint8Array(await (await fetch("/api/photo")).arrayBuffer()),
        ),
      ),
    )
    .not.toEqual(first);
  const another = await browser.newContext({
    viewport: { width: 360, height: 800 },
  });
  const returned = await another.newPage();
  await returned.goto("/");
  await returned.getByRole("button", { name: "Sou aluno" }).click();
  await returned.getByLabel("CPF", { exact: true }).fill(cpf);
  await returned.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(
    returned.locator(".topbar img[src*='/api/photo']"),
  ).toBeVisible();
  expect(
    await returned.evaluate(async () => (await fetch("/api/photo")).status),
  ).toBe(200);
  await another.close();
  const otherCpf = fakeCPF(
    String(Math.floor(100000000 + Math.random() * 899999999)),
  );
  expect(
    await tp.evaluate(
      async (cpf) =>
        (
          await fetch("/api/students/direct", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: "Outro aluno fictício",
              cpf,
              objective: "",
              level: "Iniciante",
            }),
          })
        ).status,
      otherCpf,
    ),
  ).toBe(200);
  const isolated = await browser.newContext();
  const other = await isolated.newPage();
  await other.goto("/");
  await other.getByRole("button", { name: "Sou aluno" }).click();
  await other.getByLabel("CPF", { exact: true }).fill(otherCpf);
  await other.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(other.locator(".topbar")).toBeVisible();
  expect(
    await other.evaluate(async () => (await fetch("/api/photo")).status),
  ).toBe(404);
  await isolated.close();
  const outside = await tp.evaluate(
    async () => (await fetch("/api/photo")).status,
  );
  expect(outside).toBe(404);
  await page.getByRole("button", { name: "Remover foto" }).click();
  await expect(page.getByRole("button", { name: "Remover foto" })).toHaveCount(
    0,
  );
  expect(
    await page.evaluate(async () => (await fetch("/api/photo")).status),
  ).toBe(404);
  await student.close();
  await teacher.close();
});
