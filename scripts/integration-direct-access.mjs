// Contas fictícias isoladas, somente em Supabase e aplicação locais.
import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import {
  admin,
  fakeCPF,
  fixtureDraft,
  localOnly,
  password,
} from "./demo-utils.mjs";
localOnly();
const origin = new URL(process.env.APP_URL || "http://localhost:3000");
if (!["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname))
  throw new Error("A aplicação deve ser local.");
const db = admin();
async function makeTeacher() {
  const email = `direct-${randomUUID()}@atlas.example`;
  const result = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name: "Professor fictício" },
  });
  if (result.error) throw result.error;
  const updated = await db
    .from("profiles")
    .update({ role: "teacher" })
    .eq("id", result.data.user.id);
  if (updated.error) throw updated.error;
  return email;
}
function client() {
  const jar = new Map();
  return {
    async call(path, body) {
      const response = await fetch(`${origin.origin}/api/${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          origin: origin.origin,
          "content-type": "application/json",
          cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      for (const value of response.headers.getSetCookie()) {
        const pair = value.split(";", 1)[0];
        const index = pair.indexOf("=");
        jar.set(pair.slice(0, index), pair.slice(index + 1));
      }
      return { status: response.status, body: await response.json() };
    },
  };
}
const [email1, email2] = await Promise.all([makeTeacher(), makeTeacher()]);
const a = client(),
  b = client(),
  student = client();
assert.equal(
  (await a.call("auth/login", { email: email1, password })).status,
  200,
);
assert.equal(
  (await b.call("auth/login", { email: email2, password })).status,
  200,
);
const cpf = fakeCPF(String(randomInt(100000000, 999999999)));
const masked = cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
const values = {
  name: "Aluno fictício",
  cpf,
  objective: "",
  level: "Iniciante",
};
const [one, repeat, second] = await Promise.all([
  a.call("students/direct", values),
  a.call("students/direct", { ...values, cpf: masked }),
  b.call("students/direct", values),
]);
assert.equal(one.status, 200, JSON.stringify(one.body));
assert.equal(repeat.status, 200, JSON.stringify(repeat.body));
assert.equal(second.status, 200, JSON.stringify(second.body));
assert.equal(one.body.data, repeat.body.data);
assert.notEqual(one.body.data, second.body.data);
const ar = await a.call("data"),
  br = await b.call("data");
assert.ok(
  ar.body.relationships.some(
    (r) => r.id === one.body.data && r.status === "active",
  ),
);
assert.ok(!ar.body.relationships.some((r) => r.id === second.body.data));
assert.ok(
  br.body.relationships.some(
    (r) => r.id === second.body.data && r.status === "active",
  ),
);
assert.equal((await student.call("auth/student", { cpf: masked })).status, 200);
const st1 = await student.call("data");
assert.equal(st1.body.profile.role, "student");
assert.equal(
  st1.body.relationships.filter((r) =>
    [one.body.data, second.body.data].includes(r.id),
  ).length,
  2,
);
assert.equal((await student.call("students/direct", values)).status, 403);
const plain = client();
assert.equal((await plain.call("auth/student", { cpf })).status, 200);
assert.equal((await plain.call("data")).body.profile.id, st1.body.profile.id);
// Publicação e execução usam exclusivamente a sessão real de cada ator.
const draft = fixtureDraft(
  ar.body.exercises.filter((exercise) => !exercise.owner_id),
);
const saved = await a.call("plans/save", {
  id: null,
  relationshipId: one.body.data,
  isTemplate: false,
  draft,
  revision: 0,
});
assert.equal(saved.status, 200, JSON.stringify(saved.body));
assert.equal(
  (
    await b.call("plans/publish", {
      id: saved.body.data.id,
      revision: saved.body.data.revision,
    })
  ).status,
  400,
);
assert.equal(
  (
    await a.call("plans/publish", {
      id: saved.body.data.id,
      revision: saved.body.data.revision,
    })
  ).status,
  200,
);
const published = await student.call("data");
assert.ok(published.body.studentPlans.some((p) => p.id === saved.body.data.id));
const division = draft.divisions[0],
  exercise = division.exercises[0];
const started = await student.call("sessions/start", {
  planId: saved.body.data.id,
  divisionId: division.id,
});
assert.equal(started.status, 200, JSON.stringify(started.body));
const set = {
  sessionId: started.body.data,
  prescriptionId: exercise.id,
  number: 1,
  status: "done",
  reps: 10,
  load: 20,
  seconds: null,
};
assert.equal((await student.call("sessions/set", set)).status, 200);
assert.equal((await student.call("sessions/set", set)).status, 200);
const reloaded = await student.call("data");
assert.equal(
  reloaded.body.sessions.find((s) => s.id === started.body.data).status,
  "in_progress",
);
assert.equal(
  reloaded.body.logs.filter((l) => l.session_id === started.body.data).length,
  1,
);
assert.equal(
  (
    await student.call("sessions/finish", {
      id: started.body.data,
      confirm: true,
    })
  ).status,
  200,
);
assert.equal(
  (await student.call("data")).body.sessions.find(
    (s) => s.id === started.body.data,
  ).status,
  "completed",
);
assert.ok(
  (await a.call("data")).body.sessions.some((s) => s.id === started.body.data),
);
assert.ok(
  !(await b.call("data")).body.sessions.some((s) => s.id === started.body.data),
);

// Simula queda após criação da conta Auth e antes do vínculo.
const retryCpf = fakeCPF(String(randomInt(100000000, 999999999)));
const reservation = await db.rpc("reserve_direct_student", {
  p_teacher: ar.body.profile.id,
  p_cpf: retryCpf,
});
if (reservation.error) throw reservation.error;
const partial = await db.auth.admin.createUser({
  email: `${reservation.data.student_id}@student.repmesh.invalid`,
  email_confirm: true,
  user_metadata: { name: "Aluno fictício" },
  app_metadata: { repmesh_student_id: reservation.data.student_id },
});
if (partial.error) throw partial.error;
assert.equal(
  (await a.call("students/direct", { ...values, cpf: retryCpf })).status,
  200,
);
const retried = client();
assert.equal(
  (await retried.call("auth/student", { cpf: retryCpf })).status,
  200,
);
assert.equal(
  (await retried.call("data")).body.profile.id,
  partial.data.user.id,
);
const unknown = fakeCPF(String(randomInt(100000000, 999999999)));
assert.equal(
  (await client().call("auth/student", { cpf: unknown })).status,
  400,
);
console.log(
  "Cadastro, falha parcial, dois professores, publicação, treino, retomada e isolamento: aprovados.",
);
