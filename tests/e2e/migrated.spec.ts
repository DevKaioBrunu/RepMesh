import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  admin,
  fakeCPF,
  fixtureDraft,
  localOnly,
  login,
  password,
  rpc,
} from "../../scripts/demo-utils.mjs";

test("conta existente entra por CPF e retoma sessão e versão anteriores", async ({
  browser,
}) => {
  localOnly();
  const service = admin();
  const teacherEmail = `legacy-teacher-${randomUUID()}@atlas.example`;
  const teacherUser = await service.auth.admin.createUser({
    email: teacherEmail,
    password: password!,
    email_confirm: true,
    user_metadata: { name: "Professor fictício" },
  });
  expect(teacherUser.error).toBeNull();
  expect(
    (
      await service
        .from("profiles")
        .update({ role: "teacher" })
        .eq("id", teacherUser.data.user!.id)
    ).error,
  ).toBeNull();
  const teacher = await login(teacherEmail);
  const cpf = fakeCPF(
    String(Math.floor(100000000 + Math.random() * 899999999)),
  );
  const reserved = await rpc(service, "reserve_direct_student", {
    p_teacher: teacherUser.data.user!.id,
    p_cpf: cpf,
  });
  const studentEmail = `${reserved.student_id}@student.repmesh.invalid`;
  const studentUser = await service.auth.admin.createUser({
    email: studentEmail,
    password: password!,
    email_confirm: true,
    user_metadata: { name: "Aluno fictício" },
    app_metadata: { repmesh_student_id: reserved.student_id },
  });
  expect(studentUser.error).toBeNull();
  const rid = await rpc(service, "finish_direct_student", {
    p_teacher: teacherUser.data.user!.id,
    p_student: reserved.student_id,
    p_account: studentUser.data.user!.id,
    p_name: "Aluno fictício",
    p_objective: "",
    p_level: "Iniciante",
  });
  const student = await login(studentEmail);
  const catalog = await teacher
    .from("exercises")
    .select("*")
    .is("owner_id", null)
    .order("id");
  expect(catalog.error).toBeNull();
  const draft = fixtureDraft(catalog.data);
  const plan = await rpc(teacher, "save_plan", {
    p_id: null,
    p_relationship: rid,
    p_template: false,
    p_draft: draft,
    p_revision: 0,
  });
  const version = await rpc(teacher, "publish_plan", {
    p_id: plan.id,
    p_revision: plan.revision,
  });
  const session = await rpc(student, "start_session", {
    p_plan: plan.id,
    p_division: draft.divisions[0].id,
  });
  await rpc(student, "record_set", {
    p_session: session,
    p_prescription: draft.divisions[0].exercises[0].id,
    p_number: 1,
    p_status: "done",
    p_reps: 10,
    p_load: 25,
    p_seconds: null,
  });
  const ctx = await browser.newContext({
    viewport: { width: 360, height: 800 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "Sou aluno" }).click();
  await page.getByLabel("CPF", { exact: true }).fill(cpf);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.locator(".topbar")).toBeVisible();
  const snapshot = await page.evaluate(async () =>
    (await fetch("/api/data")).json(),
  );
  expect(snapshot.profile.id).toBe(studentUser.data.user!.id);
  expect(
    snapshot.sessions.find((s: { id: string }) => s.id === session).version_id,
  ).toBe(version);
  expect(
    snapshot.logs.some(
      (l: { session_id: string; load: number }) =>
        l.session_id === session && Number(l.load) === 25,
    ),
  ).toBe(true);
  await page.goto(`/sessao/${session}`);
  await expect(
    page.getByRole("heading", { name: "Registrar série 2" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Registrar série 2" }),
  ).toBeVisible();
  await ctx.close();
});
