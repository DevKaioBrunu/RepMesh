import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  admin,
  fakeCPF,
  localOnly,
  password,
} from "../../scripts/demo-utils.mjs";

test("professor confirma vínculo antigo sem expor CPF", async ({ browser }) => {
  localOnly();
  const service = admin();
  const email = `transition-${randomUUID()}@atlas.example`;
  const created = await service.auth.admin.createUser({
    email,
    password: password!,
    email_confirm: true,
    user_metadata: { name: "Professor fictício" },
  });
  expect(created.error).toBeNull();
  expect(
    (
      await service
        .from("profiles")
        .update({ role: "teacher" })
        .eq("id", created.data.user!.id)
    ).error,
  ).toBeNull();
  const cpf = fakeCPF(
    String(Math.floor(100000000 + Math.random() * 899999999)),
  );
  const reserved = await service.rpc("reserve_direct_student", {
    p_teacher: created.data.user!.id,
    p_cpf: cpf,
  });
  expect(reserved.error).toBeNull();
  const registered = await service
    .from("relationships")
    .insert({
      teacher_id: created.data.user!.id,
      student_id: reserved.data.student_id,
      display_name: "Aluno pendente fictício",
      status: "pending",
    })
    .select("id")
    .single();
  expect(registered.error).toBeNull();
  const rid = registered.data!.id;
  const expired = await service
    .from("invitations")
    .insert({
      relationship_id: rid,
      status: "pending",
      expires_at: "2000-01-01T00:00:00Z",
    });
  expect(expired.error).toBeNull();
  const browserContext = await browser.newContext();
  const page = await browserContext.newPage();
  await page.goto("/");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.locator(".topbar")).toBeVisible();
  await page.goto(`/alunos?aluno=${rid}`);
  await expect(
    page.getByRole("button", { name: "Confirmar cadastro" }),
  ).toBeVisible();
  expect(await page.locator("body").innerText()).not.toContain(cpf);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Confirmar cadastro" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Aluno confirmado" }),
  ).toBeVisible();
  const repeat = await page.evaluate(
    async (id) =>
      (
        await fetch("/api/students/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        })
      ).status,
    rid,
  );
  expect(repeat).toBe(200);
  const studentContext = await browser.newContext();
  const student = await studentContext.newPage();
  await student.goto("/");
  await student.getByRole("button", { name: "Sou aluno" }).click();
  await student.getByLabel("CPF", { exact: true }).fill(cpf);
  await student.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(student.locator(".topbar")).toBeVisible();
  const denied = await student.evaluate(
    async (id) =>
      (
        await fetch("/api/students/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        })
      ).status,
    rid,
  );
  expect(denied).toBe(403);
  await studentContext.close();
  await browserContext.close();
});
