// Executar somente em base descartável após 202612140001 e antes de 202612140002.
import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  admin,
  fakeCPF,
  localOnly,
  login,
  password,
  rpc,
} from "../scripts/demo-utils.mjs";

localOnly();
const db = admin();
const batch = () => rpc(db, "repmesh_identity_batch");
assert.equal(
  (await batch()).length,
  0,
  "Use uma base de ensaio sem contas antigas.",
);
async function create(email, app_metadata) {
  const result = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata,
    user_metadata: { name: "Teste de migração" },
  });
  assert.equal(result.error, null);
  return result.data.user;
}
const teacher = await create(`test-${randomUUID()}@example.invalid`);
assert.equal(
  (await db.from("profiles").update({ role: "teacher" }).eq("id", teacher.id))
    .error,
  null,
);
const client = await login(teacher.email);
assert.ok((await client.rpc("repmesh_identity_batch")).error);

const cases = [];
for (const linked of [true, false]) {
  const cpf = fakeCPF(String(randomInt(100000000, 999999999)));
  const reserve = () =>
    rpc(db, "reserve_direct_student", { p_teacher: teacher.id, p_cpf: cpf });
  const { student_id: student } = await reserve();
  const original = await create(`${student}@student.gymsheet.invalid`, {
    gymsheet_student_id: student,
    other: "preservado",
  });
  const finish = () =>
    rpc(db, "finish_direct_student", {
      p_teacher: teacher.id,
      p_student: student,
      p_account: original.id,
      p_name: "Aluno fictício",
      p_objective: "",
      p_level: "Iniciante",
    });
  assert.equal((await reserve()).candidate_id, original.id);
  if (linked) {
    const duplicate = await create(`${student}@student.repmesh.invalid`, {
      repmesh_student_id: student,
    });
    await assert.rejects(reserve, /inconsistente/);
    await assert.rejects(finish, /inconsistente/);
    await assert.rejects(batch, /inconsistente/);
    assert.equal((await db.auth.admin.deleteUser(duplicate.id)).error, null);
  }
  const relationship = linked ? await finish() : null;
  cases.push({ cpf, student, original, reserve, finish, relationship });
}
assert.deepEqual((await batch()).map((u) => u.linked).sort(), [false, true]);
function convert() {
  execFileSync(process.execPath, ["supabase/migrate-repmesh.mjs", "--apply"], {
    stdio: "inherit",
  });
}
convert();
convert();
for (const { cpf, student, original, reserve, finish, relationship } of cases) {
  assert.equal((await reserve()).candidate_id, original.id);
  const rid = await finish();
  if (relationship) assert.equal(rid, relationship);
  const email = await rpc(db, "resolve_student_login", { p_cpf: cpf });
  assert.equal(email, `${student}@student.repmesh.invalid`);
  const session = await login(email);
  const {
    data: { user },
  } = await session.auth.getUser();
  assert.equal(user.id, original.id);
  assert.equal(user.app_metadata.other, "preservado");
  assert.equal(user.app_metadata.repmesh_student_id, student);
  assert.equal("gymsheet_student_id" in user.app_metadata, false);
}
console.log(
  "Conversão, conflito, retomada, senha, permissões e idempotência verificados.",
);
