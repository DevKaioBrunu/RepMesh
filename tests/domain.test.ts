import { describe, expect, it } from "vitest";
import {
  draftSchema,
  normalizeCPF,
  directStudentSchema,
  validCPF,
} from "../src/domains/validation";
import {
  blankDraft,
  copyDraft,
  prescription,
  sessionSummary,
  type Exercise,
} from "../src/domains/types";
function cpf(base: string) {
  let s = base;
  for (const n of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Number(s[i]) * (n + 1 - i);
    s += ((sum * 10) % 11) % 10;
  }
  return s;
}
const sample = cpf("987654321");
describe("identificação privada", () => {
  it("normaliza e aceita máscara sem mudar a identidade", () => {
    const mask = sample.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
    expect(validCPF(mask)).toBe(true);
    expect(normalizeCPF(mask)).toBe(sample);
  });
  it("rejeita repetidos, incompletos e dígitos errados", () => {
    for (const value of [
      "11111111111",
      "00000000000",
      "123",
      sample.slice(0, 10) + ((Number(sample[10]) + 1) % 10),
    ])
      expect(validCPF(value)).toBe(false);
  });
  it("rejeita CPF inválido também na regra de servidor", () => {
    expect(
      directStudentSchema.safeParse({
        name: "Aluno fictício",
        cpf: "00000000000",
      }).success,
    ).toBe(false);
  });
});
describe("prescrição e cópias", () => {
  const ex: Exercise = {
    id: crypto.randomUUID(),
    owner_id: null,
    name: "Exercício de teste",
    muscle: "Peito",
    equipment: "Barra",
    instructions: "Controle",
    secondary_muscles: "",
    media_url: null,
    archived: false,
  };
  it("cópia tem divisões e prescrições independentes", () => {
    const original = blankDraft();
    original.divisions[0].exercises = [prescription(ex)];
    const copy = copyDraft(original);
    copy.divisions[0].exercises[0].sets = 5;
    expect(original.divisions[0].exercises[0].sets).toBe(3);
    expect(copy.divisions[0].id).not.toBe(original.divisions[0].id);
    expect(copy.divisions[0].exercises[0].id).not.toBe(
      original.divisions[0].exercises[0].id,
    );
  });
  it("rejeita faixa invertida e vigência inválida", () => {
    const d = blankDraft();
    d.divisions[0].exercises = [
      { ...prescription(ex), repsMin: 12, repsMax: 8 },
    ];
    expect(draftSchema.safeParse(d).success).toBe(false);
    d.divisions[0].exercises = [];
    d.startDate = "2026-12-08";
    d.endDate = "2026-12-01";
    expect(draftSchema.safeParse(d).success).toBe(false);
  });
  it("conta somente execução realizada, não séries puladas", () => {
    const s = {
      id: "s",
      started_at: "2026-12-08T12:00:00Z",
      completed_at: "2026-12-08T12:20:00Z",
    };
    const logs = [
      { session_id: "s", status: "done", prescription_id: "e" },
      { session_id: "s", status: "skipped", prescription_id: "f" },
    ];
    expect(
      sessionSummary(
        s as Parameters<typeof sessionSummary>[0],
        logs as Parameters<typeof sessionSummary>[1],
      ),
    ).toEqual({ sets: 1, exercises: 1, minutes: 20 });
  });
});
