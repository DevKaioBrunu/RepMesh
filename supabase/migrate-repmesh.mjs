// Somente durante a transição 202612140001, com as escritas da aplicação pausadas.
import { admin, localOnly } from "../scripts/demo-utils.mjs";

localOnly();
const db = admin();
const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== "--apply"))
  throw new Error(
    "Use sem argumentos para conferir ou --apply para converter.",
  );

async function inventory() {
  const { data, error } = await db.rpc("repmesh_identity_batch");
  if (error || !Array.isArray(data))
    throw new Error(
      "Inventário indisponível ou inconsistente. Confira a migração de transição e os pares de identidade.",
    );
  const linked = data.filter((user) => user.linked).length;
  console.log(
    `Contas antigas vinculadas: ${linked}. Reservas: ${data.length - linked}.`,
  );
  return data;
}

const batch = await inventory();
if (args[0] === "--apply") {
  for (const { id, student } of batch) {
    const { data: current, error } = await db.auth.admin.getUserById(id);
    if (
      error ||
      current.user.email !== `${student}@student.gymsheet.invalid` ||
      current.user.app_metadata.gymsheet_student_id !== student ||
      "repmesh_student_id" in current.user.app_metadata
    )
      throw new Error(
        "A identidade mudou durante a operação. Confira o inventário.",
      );
    const email = `${student}@student.repmesh.invalid`;
    const result = await db.auth.admin.updateUserById(id, {
      email,
      email_confirm: true,
      app_metadata: { repmesh_student_id: student, gymsheet_student_id: null },
    });
    const user = result.data.user;
    if (
      result.error ||
      user?.id !== id ||
      user.email !== email ||
      user.app_metadata.repmesh_student_id !== student ||
      "gymsheet_student_id" in user.app_metadata
    )
      throw new Error(
        "Conversão interrompida. Confira a última conta antes de retomar.",
      );
  }
  if ((await inventory()).length)
    throw new Error("Ainda há contas a converter.");
  console.log(`Conversões verificadas: ${batch.length}.`);
}
