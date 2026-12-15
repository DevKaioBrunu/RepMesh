import {
  test,
  expect,
  type Browser,
  type APIRequestContext,
} from "@playwright/test";
import { randomUUID } from "node:crypto";
import { admin, localOnly, password } from "../../scripts/demo-utils.mjs";

const mailpit = process.env.MAILPIT_URL || "http://127.0.0.1:54324";

async function recover(
  browser: Browser,
  request: APIRequestContext,
  email: string,
) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "Esqueci a senha" }).click();
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Enviar instruções" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Se houver uma conta" }),
  ).toBeVisible();
  let messageId = "";
  await expect
    .poll(async () => {
      const inbox = await (
        await request.get(`${mailpit}/api/v1/messages`)
      ).json();
      messageId =
        inbox.messages?.find((m: { To: { Address: string }[] }) =>
          m.To.some((to) => to.Address === email),
        )?.ID || "";
      return Boolean(messageId);
    })
    .toBe(true);
  const mail = await (
    await request.get(`${mailpit}/api/v1/message/${messageId}`)
  ).json();
  expect(mail.Subject).toBe("Redefina sua senha do RepMesh");
  expect(mail.HTML).toContain("Redefina sua senha do RepMesh");
  const link = (mail.Text as string).match(/https?:\/\/[^\s<>()]+/)?.[0];
  expect(link).toBeTruthy();
  await page.goto(link!);
  await expect(page.getByRole("heading", { name: "Nova senha" })).toBeVisible();
  const replacement = `Nova-${randomUUID()}-senha`;
  await page.getByLabel("Nova senha").fill(replacement);
  await page.getByRole("button", { name: "Salvar senha" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Senha atualizada" }),
  ).toBeVisible();
  await context.close();
  const again = await browser.newContext();
  const check = await again.newPage();
  await check.goto("/");
  await check.getByLabel("E-mail", { exact: true }).fill(email);
  await check.getByLabel("Senha", { exact: true }).fill(replacement);
  await check.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(
    check.getByRole("heading", { name: /Administração|Vamos em frente/ }),
  ).toBeVisible();
  await again.close();
}

test("professor e administrador recuperam senha", async ({
  browser,
  request,
}) => {
  localOnly();
  const service = admin();
  const teacherEmail = `recover-teacher-${randomUUID()}@atlas.example`,
    adminEmail = `recover-admin-${randomUUID()}@atlas.example`,
    nonce = randomUUID();
  const teacher = await service.auth.admin.createUser({
    email: teacherEmail,
    password: password!,
    email_confirm: true,
    user_metadata: { name: "Professor fictício" },
  });
  expect(teacher.error).toBeNull();
  const administrator = await service.auth.admin.createUser({
    email: adminEmail,
    password: password!,
    email_confirm: true,
    user_metadata: { name: "Administrador fictício" },
    app_metadata: { admin_bootstrap_nonce: nonce },
  });
  expect(administrator.error).toBeNull();
  try {
    expect(
      (
        await service
          .from("profiles")
          .update({ role: "teacher" })
          .eq("id", teacher.data.user!.id)
      ).error,
    ).toBeNull();
    expect(
      (
        await service.rpc("bootstrap_first_admin", {
          p_account: administrator.data.user!.id,
          p_nonce: nonce,
        })
      ).error,
    ).toBeNull();
    await recover(browser, request, teacherEmail);
    await recover(browser, request, adminEmail);
  } finally {
    for (const id of [teacher.data.user!.id, administrator.data.user!.id]) {
      const result = await service.auth.admin.deleteUser(id);
      if (result.error) throw result.error;
    }
  }
});
