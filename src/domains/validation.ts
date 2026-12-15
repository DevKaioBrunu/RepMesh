import { z } from "zod";
import { ptBR } from "zod/locales";
z.config(ptBR());
export const normalizeCPF = (value: string) => value.replace(/\D/g, "");
export function validCPF(value: string): boolean {
  const cpf = normalizeCPF(value);
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  for (const n of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Number(cpf[i]) * (n + 1 - i);
    const digit = (sum * 10) % 11;
    if ((digit === 10 ? 0 : digit) !== Number(cpf[n])) return false;
  }
  return true;
}
const text = (max = 500) => z.string().trim().max(max);
const uuid = z.uuid();
export const directStudentSchema = z.object({
  name: text(100).min(2, "Informe o nome completo"),
  cpf: z.string().refine(validCPF, "CPF inválido. Confira os 11 dígitos."),
  objective: text().default(""),
  level: text(50).default("Iniciante"),
});
export const exerciseSchema = z.object({
  id: uuid.nullable().optional(),
  name: text(120).min(2),
  muscle: text(80).min(1),
  secondaryMuscles: text(150).default(""),
  equipment: text(80).min(1),
  instructions: text(3000).default(""),
  mediaUrl: z
    .union([z.literal(""), z.url().startsWith("https://")])
    .default(""),
});
export const prescriptionSchema = z
  .object({
    id: uuid,
    exerciseId: uuid,
    name: text(120).min(2),
    sets: z.number().int().min(1).max(20),
    mode: z.enum(["reps", "time", "bodyweight"]),
    repsMin: z.number().int().min(1).max(1000),
    repsMax: z.number().int().min(1).max(1000),
    seconds: z.number().int().min(1).max(86400),
    load: z.number().min(0).max(10000).nullable(),
    rest: z.number().int().min(0).max(3600),
    notes: text(2000),
  })
  .refine((e) => e.mode === "time" || e.repsMax >= e.repsMin, {
    message: "A repetição máxima deve ser maior ou igual à mínima",
    path: ["repsMax"],
  });
export const draftSchema = z
  .object({
    title: text(120).min(2, "Informe o título"),
    objective: text(),
    level: text(50),
    startDate: z.union([z.literal(""), z.iso.date()]),
    endDate: z.union([z.literal(""), z.iso.date()]),
    notes: text(4000),
    divisions: z
      .array(
        z.object({
          id: uuid,
          name: text(100).min(1),
          days: z.array(z.number().int().min(0).max(6)).max(7),
          exercises: z.array(prescriptionSchema).max(80),
        }),
      )
      .min(1)
      .max(20),
  })
  .refine((d) => !d.startDate || !d.endDate || d.endDate >= d.startDate, {
    message: "A data final deve ser posterior à inicial",
    path: ["endDate"],
  });
export const savePlanSchema = z.object({
  id: uuid.nullable(),
  relationshipId: uuid.nullable(),
  isTemplate: z.boolean(),
  draft: draftSchema,
  revision: z.number().int().nonnegative(),
});
export const setSchema = z.object({
  sessionId: uuid,
  prescriptionId: uuid,
  number: z.number().int().min(1).max(20),
  status: z.enum(["done", "skipped"]),
  reps: z.number().int().min(0).max(1000).nullable(),
  load: z.number().min(0).max(10000).nullable(),
  seconds: z.number().int().min(0).max(86400).nullable(),
});
export const idSchema = z.object({ id: uuid });
