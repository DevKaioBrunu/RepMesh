import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  admin,
  localOnly,
  password,
  fakeCPF,
  fixtureDraft,
} from "../../scripts/demo-utils.mjs";

test("administrador gerencia professores e exclui aluno preservando histórico", async ({
  browser,
}) => {
  localOnly();
  const service = admin();
  const nonce = randomUUID(),
    existingAdminEmail = process.env.TEST_ADMIN_EMAIL,
    adminEmail = existingAdminEmail || `admin-${randomUUID()}@atlas.example`,
    adminPassword = existingAdminEmail
      ? process.env.TEST_ADMIN_PASSWORD!
      : password!,
    teacherEmail = `teacher-${randomUUID()}@atlas.example`,
    secondTeacherEmail = `teacher-${randomUUID()}@atlas.example`;
  let adminId: string | undefined;
  if (!existingAdminEmail) {
    const created = await service.auth.admin.createUser({
      email: adminEmail,
      password: adminPassword,
      email_confirm: true,
      user_metadata: { name: "Administradora fictícia" },
      app_metadata: { admin_bootstrap_nonce: nonce },
    });
    expect(created.error).toBeNull();
    adminId = created.data.user!.id;
    expect(
      (
        await service.rpc("bootstrap_first_admin", {
          p_account: adminId,
          p_nonce: nonce,
        })
      ).error,
    ).toBeNull();
  }
  try {
    const context = await browser.newContext(
      process.env.TEST_ADMIN_MOBILE
        ? { viewport: { width: 360, height: 800 } }
        : {},
    );
    const page = await context.newPage();
    await page.goto("/");
    await page.getByLabel("E-mail", { exact: true }).fill(adminEmail);
    await page.getByLabel("Senha", { exact: true }).fill(adminPassword);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Administração" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Adicionar professor" }).click();
    await page.getByLabel("Nome", { exact: true }).fill("Professor fictício");
    await page.getByLabel("E-mail", { exact: true }).fill(teacherEmail);
    await page.getByLabel("Senha inicial").fill(password!);
    await page.route(
      "**/api/admin/teachers/create",
      async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        await route.fulfill({ status: 500, json: { error: "Falha simulada" } });
      },
      { times: 1 },
    );
    await page.getByRole("button", { name: "Cadastrar professor" }).click();
    await expect(
      page.getByRole("button", { name: "Salvando…" }),
    ).toBeDisabled();
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
      "Falha simulada",
    );
    await expect(page.getByLabel("E-mail", { exact: true })).toHaveValue(
      teacherEmail,
    );
    await page.getByRole("button", { name: "Cadastrar professor" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Professor cadastrado" }),
    ).toBeVisible();
    const teacherContext = await browser.newContext();
    const teacher = await teacherContext.newPage();
    await teacher.goto("/");
    await teacher.getByLabel("E-mail", { exact: true }).fill(teacherEmail);
    await teacher.getByLabel("Senha", { exact: true }).fill(password!);
    await teacher.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(teacher.locator(".topbar")).toBeVisible();
    const call = async (action: string, body?: unknown) =>
      teacher.evaluate(
        async ({ action, body }) => {
          const r = await fetch(
            `/api/${action}`,
            body === undefined
              ? {}
              : {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(body),
                },
          );
          return { status: r.status, body: await r.json() };
        },
        { action, body },
      );
    expect((await call("admin/teachers/list", {})).status).toBe(403);
    const cpf = fakeCPF(
      String(Math.floor(100000000 + Math.random() * 899999999)),
    );
    const studentName = `Aluno ${randomUUID().slice(0, 8)}`;
    const student = await call("students/direct", {
      name: studentName,
      cpf,
      objective: "",
      level: "Iniciante",
    });
    expect(student.status).toBe(200);
    // Um homônimo com outro professor deve continuar acessível após a exclusão.
    const secondTeacherName = `Outro professor ${randomUUID().slice(0, 8)}`;
    const createSecondTeacher = await page.evaluate(
      async (payload) => {
        const response = await fetch("/api/admin/teachers/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        return response.status;
      },
      {
        name: secondTeacherName,
        email: secondTeacherEmail,
        password: password!,
      },
    );
    expect(createSecondTeacher).toBe(200);
    const secondContext = await browser.newContext();
    const secondTeacher = await secondContext.newPage();
    await secondTeacher.goto("/");
    await secondTeacher
      .getByLabel("E-mail", { exact: true })
      .fill(secondTeacherEmail);
    await secondTeacher.getByLabel("Senha", { exact: true }).fill(password!);
    await secondTeacher
      .getByRole("button", { name: "Entrar", exact: true })
      .click();
    await expect(secondTeacher.locator(".topbar")).toBeVisible();
    const secondCpf = fakeCPF(
      String(Math.floor(100000000 + Math.random() * 899999999)),
    );
    const homonym = await secondTeacher.evaluate(
      async (payload) => {
        const response = await fetch("/api/students/direct", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        return { status: response.status, body: await response.json() };
      },
      { name: studentName, cpf: secondCpf, objective: "", level: "Iniciante" },
    );
    expect(homonym.status).toBe(200);
    const studentContext = await browser.newContext();
    const studentPage = await studentContext.newPage();
    await studentPage.goto("/");
    await studentPage.getByRole("button", { name: "Sou aluno" }).click();
    await studentPage.getByLabel("CPF", { exact: true }).fill(cpf);
    await studentPage
      .getByRole("button", { name: "Entrar", exact: true })
      .click();
    await expect(studentPage.locator(".topbar")).toBeVisible();
    const studentDenied = await studentPage.evaluate(async () => {
      const r = await fetch("/api/admin/teachers/list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      return r.status;
    });
    expect(studentDenied).toBe(403);
    const state = await call("data");
    const draft = fixtureDraft(
      state.body.exercises.filter(
        (e: { owner_id: string | null }) => !e.owner_id,
      ),
    );
    draft.title = `Ficha ${randomUUID().slice(0, 8)}`;
    const plan = await call("plans/save", {
      id: null,
      relationshipId: student.body.data,
      isTemplate: false,
      draft,
      revision: 0,
    });
    expect(plan.status).toBe(200);
    expect(
      (
        await call("plans/publish", {
          id: plan.body.data.id,
          revision: plan.body.data.revision,
        })
      ).status,
    ).toBe(200);
    const studentCall = async (action: string, body?: unknown) =>
      studentPage.evaluate(
        async ({ action, body }) => {
          const r = await fetch(
            `/api/${action}`,
            body === undefined
              ? {}
              : {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(body),
                },
          );
          return { status: r.status, body: await r.json() };
        },
        { action, body },
      );
    const started = await studentCall("sessions/start", {
      planId: plan.body.data.id,
      divisionId: draft.divisions[0].id,
    });
    expect(started.status).toBe(200);
    expect(
      (
        await studentCall("sessions/set", {
          sessionId: started.body.data,
          prescriptionId: draft.divisions[0].exercises[0].id,
          number: 1,
          status: "done",
          reps: 10,
          load: 20,
          seconds: null,
        })
      ).status,
    ).toBe(200);
    await studentPage.reload();
    const resumed = await studentCall("sessions/start", {
      planId: plan.body.data.id,
      divisionId: draft.divisions[0].id,
    });
    expect(resumed.body.data).toBe(started.body.data);
    expect(
      (
        await studentCall("sessions/set", {
          sessionId: started.body.data,
          prescriptionId: draft.divisions[0].exercises[0].id,
          number: 1,
          status: "done",
          reps: 10,
          load: 20,
          seconds: null,
        })
      ).status,
    ).toBe(200);
    expect(
      (await studentCall("data")).body.logs.filter(
        (log: { session_id: string }) => log.session_id === started.body.data,
      ),
    ).toHaveLength(1);
    expect(
      (
        await studentCall("sessions/finish", {
          id: started.body.data,
          confirm: true,
        })
      ).status,
    ).toBe(200);
    expect(
      (await call("data")).body.sessions.some(
        (s: { id: string; status: string }) =>
          s.id === started.body.data && s.status === "completed",
      ),
    ).toBe(true);
    const openSession = await studentCall("sessions/start", {
      planId: plan.body.data.id,
      divisionId: draft.divisions[0].id,
    });
    expect(openSession.status).toBe(200);
    expect(
      (
        await studentCall("sessions/set", {
          sessionId: openSession.body.data,
          prescriptionId: draft.divisions[0].exercises[0].id,
          number: 1,
          status: "done",
          reps: 10,
          load: 20,
          seconds: null,
        })
      ).status,
    ).toBe(200);
    const adminDenied = await page.evaluate(
      async (p) => {
        const r = await fetch("/api/plans/publish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(p),
        });
        return r.status;
      },
      { id: plan.body.data.id, revision: plan.body.data.revision },
    );
    expect(adminDenied).not.toBe(200);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Fichas", exact: true }),
    ).toHaveCount(0);
    await page.getByRole("tab", { name: "Alunos" }).click();
    await page.getByLabel("Buscar por nome", { exact: true }).fill(studentName);
    const row = page
      .locator(".student-list-row")
      .filter({ hasText: studentName })
      .filter({ hasText: "Professor fictício" });
    await expect(
      page
        .locator(".student-list-row")
        .filter({ hasText: studentName })
        .filter({ hasText: secondTeacherName }),
    ).toBeVisible();
    await page.bringToFront();
    await row.getByRole("button", { name: "Excluir aluno" }).click();
    const confirmation = page.getByRole("dialog", { name: "Excluir aluno" });
    await expect
      .poll(() =>
        confirmation
          .getByRole("button", { name: "Cancelar" })
          .evaluate((button) => document.activeElement === button),
      )
      .toBe(true);
    await confirmation.getByRole("button", { name: "Cancelar" }).click();
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Excluir aluno" }).click();
    await page.route(
      "**/api/admin/students/delete",
      async (route) => {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: "Falha simulada" }),
        });
      },
      { times: 1 },
    );
    await confirmation.getByRole("button", { name: "Excluir aluno" }).click();
    await expect(confirmation.getByRole("alert")).toContainText(
      "Falha simulada",
    );
    await expect(row).toBeVisible();
    await confirmation.getByRole("button", { name: "Excluir aluno" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Aluno excluído" }),
    ).toBeVisible();
    expect((await studentCall("data")).status).toBe(403);
    await expect(
      page
        .locator(".student-list-row")
        .filter({ hasText: studentName })
        .filter({ hasText: secondTeacherName }),
    ).toBeVisible();
    const otherState = await secondTeacher.evaluate(
      async () => await (await fetch("/api/data")).json(),
    );
    expect(
      otherState.relationships.some(
        (r: { id: string; status: string }) =>
          r.id === homonym.body.data && r.status === "active",
      ),
    ).toBe(true);
    await secondContext.close();
    const after = await call("data");
    expect(
      after.body.sessions.some(
        (s: { id: string; status: string }) =>
          s.id === openSession.body.data && s.status === "completed",
      ),
    ).toBe(true);
    expect(
      after.body.logs.some(
        (l: { session_id: string; load: number }) =>
          l.session_id === openSession.body.data && Number(l.load) === 20,
      ),
    ).toBe(true);
    expect(
      after.body.plans.some((p: { id: string }) => p.id === plan.body.data.id),
    ).toBe(true);
    await studentContext.close();
    await page.getByRole("tab", { name: "Professores" }).click();
    await page.getByLabel("Buscar por nome ou e-mail").fill(teacherEmail);
    const teacherForm = page
      .locator(".admin-row")
      .filter({ hasText: teacherEmail });
    page.once("dialog", (dialog) => dialog.accept());
    await teacherForm
      .getByRole("button", { name: "Bloquear", exact: true })
      .click();
    await expect(teacherForm).toContainText("Bloqueado");
    expect((await call("data")).status).toBe(403);
    await teacherForm.getByRole("button", { name: "Editar nome" }).click();
    const edit = page.getByRole("dialog", { name: "Editar professor" });
    await edit.getByLabel("Nome", { exact: true }).fill("Professor renomeado");
    await edit.getByRole("button", { name: "Salvar nome" }).click();
    await expect(teacherForm).toContainText("Professor renomeado");
    page.once("dialog", (dialog) => dialog.accept());
    await teacherForm.getByRole("button", { name: "Desbloquear" }).click();
    await expect(teacherForm).toContainText("Ativo");
    expect((await call("data")).status).toBe(200);
    await teacherContext.close();

    // Rede simulada exercita a recuperação sem alterar outros cadastros.
    let failList = true;
    let removedLast = false;
    let notifySlow!: () => void;
    const slowStarted = new Promise<void>((resolve) => {
      notifySlow = resolve;
    });
    await page.route("**/api/admin/students/search", async (route) => {
      const input = route.request().postDataJSON() as {
        search: string;
        page: number;
      };
      if (failList) {
        failList = false;
        await route.fulfill({ status: 500, json: { error: "Falha simulada" } });
        return;
      }
      if (input.search === "antigo") {
        notifySlow();
        await new Promise((resolve) => setTimeout(resolve, 1200));
        try {
          await route.fulfill({
            json: {
              data: {
                total: 1,
                items: [
                  {
                    id: "antigo",
                    name: "Resultado antigo",
                    created_at: "2026-01-01T12:00:00Z",
                    teachers: [],
                  },
                ],
              },
            },
          });
        } catch {
          /* Requisição cancelada pela nova busca. */
        }
        return;
      }
      const items =
        input.search === "novo"
          ? [
              {
                id: "novo",
                name: "Resultado novo",
                created_at: "2026-01-01T12:00:00Z",
                teachers: [],
              },
            ]
          : Array.from(
              { length: input.page === 1 ? 20 : removedLast ? 0 : 1 },
              (_, index) => ({
                id: `ficticio-${input.page}-${index}`,
                name:
                  input.page === 2
                    ? "Último fictício"
                    : `Pessoa fictícia ${index}`,
                created_at: "2026-01-01T12:00:00Z",
                teachers: [],
              }),
            );
      await route.fulfill({
        json: {
          data: {
            total: input.search === "novo" ? 1 : removedLast ? 20 : 21,
            items,
          },
        },
      });
    });
    await page.route("**/api/admin/students/delete", async (route) => {
      removedLast = true;
      await route.fulfill({ json: { ok: true } });
    });
    await page.getByRole("tab", { name: "Alunos" }).click();
    await page.getByLabel("Buscar por nome", { exact: true }).fill("");
    await expect(
      page.getByText("Não foi possível carregar a lista."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Tentar novamente" }).click();
    await page.getByRole("button", { name: "Próxima" }).click();
    await page
      .locator(".student-list-row")
      .filter({ hasText: "Último fictício" })
      .getByRole("button", { name: "Excluir aluno" })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Excluir aluno" })
      .click();
    await expect(page.getByText("Página 1 de 1")).toBeVisible();
    const search = page.getByLabel("Buscar por nome", { exact: true });
    await search.fill("antigo");
    await slowStarted;
    await search.fill("novo");
    await expect(page.getByText("Resultado novo")).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(page.getByText("Resultado antigo")).toHaveCount(0);
    await context.close();
  } finally {
    if (adminId) {
      const removal = await service.auth.admin.deleteUser(adminId);
      if (removal.error) throw removal.error;
    }
  }
});
