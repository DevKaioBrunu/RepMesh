import { mkdir, writeFile } from "node:fs/promises";
import {
  localOnly,
  admin,
  login,
  rpc,
  fakeCPF,
  fixtureDraft,
  directFixture,
  password,
  seedExerciseIds,
} from "./demo-utils.mjs";
localOnly();
const db = admin();
const people = [
  ["professor@atlas.example", "Ana Costa", "teacher"],
  ["outro-professor@atlas.example", "Pedro Lima", "teacher"],
];
const users = [];
for (let page = 1; ; page++) {
  const result = await db.auth.admin.listUsers({ page, perPage: 100 });
  if (result.error) throw result.error;
  users.push(...result.data.users);
  if (result.data.users.length < 100) break;
}
for (const [email, name, role] of people) {
  let user = users.find((u) => u.email === email);
  if (!user) {
    const { data, error } = await db.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name },
    });
    if (error) throw error;
    user = data.user;
  } else {
    const { error } = await db.auth.admin.updateUserById(user.id, { password });
    if (error) throw error;
  }
  const { error } = await db
    .from("profiles")
    .update({ role, name })
    .eq("id", user.id);
  if (error) throw error;
}
const teacher = await login(people[0][0]);
const {
  data: { user: owner },
} = await teacher.auth.getUser();
const studentFixture = await directFixture(
  db,
  owner.id,
  fakeCPF(),
  "Lucas Andrade",
  "Hipertrofia",
  "Intermediário",
);
const student = await login(studentFixture.email);
const rid = studentFixture.id;
await directFixture(
  db,
  owner.id,
  fakeCPF("876543210"),
  "Beatriz Souza",
  "Condicionamento",
);
const { data: catalog } = await teacher
  .from("exercises")
  .select("*")
  .is("owner_id", null)
  .in("id", seedExerciseIds)
  .order("id");
const { data: existing } = await teacher
  .from("plans")
  .select("*")
  .eq("relationship_id", rid)
  .limit(1);
if (!existing.length) {
  const draft = fixtureDraft(catalog);
  const plan = await rpc(teacher, "save_plan", {
    p_id: null,
    p_relationship: rid,
    p_template: false,
    p_draft: draft,
    p_revision: 0,
  });
  await rpc(teacher, "publish_plan", {
    p_id: plan.id,
    p_revision: plan.revision,
  });
  const sid = await rpc(student, "start_session", {
    p_plan: plan.id,
    p_division: draft.divisions[0].id,
  });
  for (const e of draft.divisions[0].exercises)
    for (let n = 1; n <= e.sets; n++)
      await rpc(student, "record_set", {
        p_session: sid,
        p_prescription: e.id,
        p_number: n,
        p_status: "done",
        p_reps: 12,
        p_load: e.load,
        p_seconds: null,
      });
  await rpc(student, "finish_session", { p_session: sid, p_confirm: false });
  const running = await rpc(student, "start_session", {
    p_plan: plan.id,
    p_division: draft.divisions[1].id,
  });
  const e = draft.divisions[1].exercises[0];
  await rpc(student, "record_set", {
    p_session: running,
    p_prescription: e.id,
    p_number: 1,
    p_status: "done",
    p_reps: 10,
    p_load: 20,
    p_seconds: null,
  });
  await rpc(teacher, "save_plan", {
    p_id: null,
    p_relationship: null,
    p_template: true,
    p_draft: { ...fixtureDraft(catalog), title: "Hipertrofia • Base A/B/C" },
    p_revision: 0,
  });
}
await mkdir(".local", { recursive: true });
await writeFile(
  ".local/demo-access.md",
  `# Acessos fictícios locais\n\nSenha de todas as contas: ${password}\n\n${people.map(([email, name, role]) => `- ${name} (${role}): ${email}`).join("\n")}\n\nCPF fictício do aluno ativo: ${fakeCPF()}\n`,
  { mode: 0o600 },
);
console.log(
  "Demonstração persistida: dois professores, dois alunos ativos, ficha A/B/C, modelo, histórico e sessão em andamento. Acessos em .local/demo-access.md (não versionado).",
);
