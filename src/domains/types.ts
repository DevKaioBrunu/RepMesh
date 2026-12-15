export type Role = "teacher" | "student" | "admin";
export type Profile = { id: string; name: string; role: Role };
export type Relationship = {
  id: string;
  teacher_id: string;
  student_id: string;
  display_name: string;
  objective: string;
  level: string;
  status: "pending" | "active" | "ended";
  created_at: string;
};
export type Exercise = {
  id: string;
  owner_id: string | null;
  name: string;
  muscle: string;
  secondary_muscles: string;
  equipment: string;
  instructions: string;
  media_url: string | null;
  archived: boolean;
};
export type Prescription = {
  id: string;
  exerciseId: string;
  name: string;
  mode: "reps" | "time" | "bodyweight";
  sets: number;
  repsMin: number;
  repsMax: number;
  seconds: number;
  load: number | null;
  rest: number;
  notes: string;
  instructions?: string;
  equipment?: string;
  muscle?: string;
  mediaUrl?: string | null;
};
export type Division = {
  id: string;
  name: string;
  days: number[];
  exercises: Prescription[];
};
export type Draft = {
  title: string;
  objective: string;
  level: string;
  startDate: string;
  endDate: string;
  notes: string;
  divisions: Division[];
};
export type Plan = {
  id: string;
  teacher_id: string;
  relationship_id: string | null;
  is_template: boolean;
  draft: Draft;
  revision: number;
  published_version_id: string | null;
  archived: boolean;
  updated_at: string;
};
export type Version = {
  id: string;
  plan_id: string;
  number: number;
  snapshot: Draft;
  published_at: string;
};
export type StudentPlan = {
  id: string;
  relationship_id: string;
  version_id: string;
  number: number;
  snapshot: Draft;
  teacher_name: string;
};
export type Session = {
  id: string;
  relationship_id: string;
  student_account_id: string;
  version_id: string;
  division_id: string;
  status: "in_progress" | "completed";
  started_at: string;
  completed_at: string | null;
  rest_ends_at: string | null;
};
export type SetLog = {
  id: string;
  session_id: string;
  prescription_id: string;
  set_number: number;
  status: "done" | "skipped";
  reps: number | null;
  load: number | null;
  seconds: number | null;
  updated_at: string;
};
export type Bundle = {
  profile: Profile;
  photoVersion: string | null;
  relationships: Relationship[];
  exercises: Exercise[];
  plans: Plan[];
  versions: Version[];
  sessions: Session[];
  logs: SetLog[];
  studentPlans: StudentPlan[];
  teachers: Profile[];
};
export const days = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export function blankDraft(): Draft {
  return {
    title: "Nova ficha de treino",
    objective: "Hipertrofia",
    level: "Iniciante",
    startDate: "",
    endDate: "",
    notes: "",
    divisions: [
      {
        id: crypto.randomUUID(),
        name: "A • Peito e tríceps",
        days: [],
        exercises: [],
      },
    ],
  };
}
export function prescription(ex: Exercise): Prescription {
  return {
    id: crypto.randomUUID(),
    exerciseId: ex.id,
    name: ex.name,
    mode:
      ex.equipment === "Peso corporal"
        ? ex.name.includes("Prancha")
          ? "time"
          : "bodyweight"
        : "reps",
    sets: 3,
    repsMin: 10,
    repsMax: 12,
    seconds: 30,
    load: null,
    rest: 60,
    notes: "",
  };
}
export function copyDraft(draft: Draft): Draft {
  return {
    ...structuredClone(draft),
    divisions: draft.divisions.map((d) => ({
      ...structuredClone(d),
      id: crypto.randomUUID(),
      exercises: d.exercises.map((e) => ({ ...e, id: crypto.randomUUID() })),
    })),
  };
}
export function prescriptionText(e: Prescription): string {
  return `${e.sets} × ${e.mode === "time" ? `${e.seconds}s` : `${e.repsMin}${e.repsMin === e.repsMax ? "" : `–${e.repsMax}`} rep`}${e.mode === "bodyweight" ? " · peso corporal" : ""}`;
}
export function sessionDivision(session: Session, versions: Version[]) {
  return versions
    .find((v) => v.id === session.version_id)
    ?.snapshot.divisions.find((d) => d.id === session.division_id);
}
export function sessionSummary(session: Session, logs: SetLog[]) {
  const done = logs.filter(
    (l) => l.session_id === session.id && l.status === "done",
  );
  return {
    sets: done.length,
    exercises: new Set(done.map((l) => l.prescription_id)).size,
    minutes: Math.max(
      1,
      Math.round(
        ((session.completed_at
          ? Date.parse(session.completed_at)
          : Date.now()) -
          Date.parse(session.started_at)) /
          60000,
      ),
    ),
  };
}
