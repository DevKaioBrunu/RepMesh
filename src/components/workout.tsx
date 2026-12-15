"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Dumbbell,
  Flame,
  Play,
  RotateCcw,
  SkipForward,
  Timer,
} from "lucide-react";
import type { PageProps } from "./app";
import { MovementGuide } from "./movement-guide";
import { Empty, Head, date } from "./ui";
import {
  days,
  prescriptionText,
  sessionDivision,
  sessionSummary,
} from "@/domains/types";
import type { z } from "zod";
import type { setSchema } from "@/domains/validation";
type SetInput = z.infer<typeof setSchema>;
export function StudentHome({ data, mutate, busy }: PageProps) {
  const router = useRouter();
  const current = data.sessions.find((s) => s.status === "in_progress");
  const today = new Date().getDay();
  return (
    <>
      <Head
        eyebrow="Seu espaço de treino"
        title={`Bora, ${data.profile.name.split(" ")[0]}?`}
        text="Encontre seu ritmo. Faça cada repetição valer."
      />
      {current && (
        <section className="continue-card">
          <span className="activity-icon">
            <Play size={24} />
          </span>
          <div className="grow">
            <h2>Seu treino está em andamento</h2>
            <p>
              {sessionDivision(current, data.versions)?.name} · iniciado em{" "}
              {date(current.started_at)}
            </p>
          </div>
          <Link className="btn primary" href={`/sessao/${current.id}`}>
            Continuar treino
            <ArrowRight size={18} />
          </Link>
        </section>
      )}
      {!data.studentPlans.length ? (
        <Empty
          title="Seu próximo treino está a caminho"
          text="Seu professor precisa publicar uma ficha para ela aparecer aqui."
        />
      ) : (
        <div className="student-plans">
          {data.studentPlans.map((p) => (
            <section className="student-plan" key={p.id}>
              <div className="student-plan-heading">
                <div>
                  <span className="tag">Versão {p.number}</span>
                  <h2>{p.snapshot.title}</h2>
                  <p className="muted">
                    Professor: {p.teacher_name} · {p.snapshot.objective}
                  </p>
                </div>
                <Dumbbell size={32} />
              </div>
              {p.snapshot.notes && (
                <p className="teacher-note">{p.snapshot.notes}</p>
              )}
              <div className="student-divisions">
                {p.snapshot.divisions.map((d, i) => (
                  <article
                    className={`student-division ${d.days.includes(today) ? "today" : ""}`}
                    key={d.id}
                  >
                    <div className="student-division-top">
                      <span className="division-letter">
                        {String.fromCharCode(65 + i)}
                      </span>
                      <div className="grow">
                        <h3>{d.name}</h3>
                        <p>
                          {d.exercises.length} exercícios ·{" "}
                          {d.exercises.reduce((n, e) => n + e.sets, 0)} séries
                        </p>
                      </div>
                      {d.days.includes(today) && (
                        <span className="tag lime">Hoje</span>
                      )}
                    </div>
                    <p className="muted small-text">
                      {d.days.length
                        ? d.days.map((day) => days[day]).join(" / ")
                        : "Você escolhe o dia"}
                    </p>
                    <ul className="movement-list">
                      {d.exercises.slice(0, 4).map((e) => (
                        <li key={e.id}>
                          {e.name}
                          <span>{prescriptionText(e)}</span>
                        </li>
                      ))}
                      {d.exercises.length > 4 && (
                        <li className="muted">
                          e mais {d.exercises.length - 4} movimentos
                        </li>
                      )}
                    </ul>
                    <button
                      className="btn primary full"
                      disabled={busy}
                      onClick={async () => {
                        const r = await mutate<string>("sessions/start", {
                          planId: p.id,
                          divisionId: d.id,
                        });
                        if (r) router.push(`/sessao/${r.data}`);
                      }}
                    >
                      <Play size={17} />
                      {current ? "Continuar treino" : "Iniciar treino"}
                    </button>
                  </article>
                ))}
              </div>
              {p.snapshot.startDate || p.snapshot.endDate ? (
                <p className="muted small-text">
                  Vigência: {p.snapshot.startDate || "sem início definido"} até{" "}
                  {p.snapshot.endDate || "sem fim definido"}
                </p>
              ) : null}
            </section>
          ))}
        </div>
      )}
    </>
  );
}
export function Workout({
  data,
  mutate,
  busy,
  sessionId,
}: PageProps & { sessionId: string }) {
  const s = data.sessions.find((s) => s.id === sessionId);
  const division = s ? sessionDivision(s, data.versions) : undefined;
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now()),
    [selection, setSelection] = useState<{
      exercise: number;
      set: number;
    } | null>(null),
    [pending, setPending] = useState<SetInput | null>(() => {
      try {
        if (typeof window !== "undefined") {
          const raw = localStorage.getItem(
            `atlas-set:${data.profile.id}:${sessionId}`,
          );
          if (raw) return JSON.parse(raw);
        }
      } catch {}
      return null;
    });
  const posting = useRef(false);
  const key = `atlas-set:${data.profile.id}:${sessionId}`;
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!s || !division)
    return (
      <Empty
        title="Treino indisponível"
        text="Esta sessão não existe ou não pertence ao seu acompanhamento."
        action={
          <Link className="btn secondary" href="/treino">
            Voltar para treino
          </Link>
        }
      />
    );
  const logs = data.logs.filter((l) => l.session_id === s.id);
  const expected = division.exercises.reduce((n, e) => n + e.sets, 0);
  const done = logs.filter((l) => l.status === "done").length;
  const remaining = expected - logs.length;
  const summary = sessionSummary(s, data.logs);
  if (s.status === "completed")
    return (
      <section className="completion">
        <span className="completion-icon">
          <CheckCircle2 size={54} />
        </span>
        <p className="eyebrow">Treino concluído</p>
        <h1>
          Mais um passo
          <br />
          na sua evolução.
        </h1>
        <p className="muted">{division.name}</p>
        <div className="completion-stats">
          <div>
            <strong>{summary.minutes}</strong>
            <span>minutos</span>
          </div>
          <div>
            <strong>{summary.exercises}</strong>
            <span>exercícios</span>
          </div>
          <div>
            <strong>{summary.sets}</strong>
            <span>séries realizadas</span>
          </div>
        </div>
        <Link className="btn primary full" href="/historico">
          Ver meu histórico
          <ArrowRight size={18} />
        </Link>
        <Link className="btn secondary full" href="/treino">
          Voltar para treino
        </Link>
      </section>
    );
  let next = { exercise: Math.max(0, division.exercises.length - 1), set: 1 };
  let found = false;
  for (let i = 0; i < division.exercises.length && !found; i++) {
    for (let n = 1; n <= division.exercises[i].sets; n++) {
      if (
        !logs.some(
          (l) =>
            l.prescription_id === division.exercises[i].id &&
            l.set_number === n,
        )
      ) {
        next = { exercise: i, set: n };
        found = true;
        break;
      }
    }
  }
  const current = selection || next;
  const e = division.exercises[current.exercise];
  const log = logs.find(
    (l) => l.prescription_id === e.id && l.set_number === current.set,
  );
  const last = data.logs
    .filter(
      (l) =>
        l.session_id !== s.id &&
        l.status === "done" &&
        data.sessions.some(
          (old) =>
            old.id === l.session_id &&
            data.versions.some(
              (v) =>
                v.id === old.version_id &&
                v.snapshot.divisions.some((d) =>
                  d.exercises.some(
                    (ex) =>
                      ex.id === l.prescription_id &&
                      ex.exerciseId === e.exerciseId,
                  ),
                ),
            ),
        ),
    )
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  const rest = s.rest_ends_at
    ? Math.max(0, Math.ceil((Date.parse(s.rest_ends_at) - now) / 1000))
    : 0;
  const elapsed = Math.max(
    0,
    Math.floor((now - Date.parse(s.started_at)) / 60000),
  );
  async function record(input: SetInput) {
    if (posting.current) return;
    posting.current = true;
    setPending(input);
    try {
      localStorage.setItem(key, JSON.stringify(input));
    } catch {
      /* mantido em estado até reenvio */
    }
    const result = await mutate(
      "sessions/set",
      input,
      input.status === "skipped" ? "Série pulada." : "Série registrada.",
    );
    if (result) {
      setPending(null);
      localStorage.removeItem(key);
      setSelection(null);
    }
    posting.current = false;
  }
  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    await record({
      sessionId: s!.id,
      prescriptionId: e.id,
      number: current.set,
      status: "done",
      reps: e.mode === "time" ? null : Number(f.get("reps")),
      load:
        e.mode === "bodyweight"
          ? 0
          : e.mode === "time"
            ? null
            : Number(f.get("load")),
      seconds: e.mode === "time" ? Number(f.get("seconds")) : null,
    });
  }
  return (
    <div className="workout">
      <Link className="back-link" href="/treino">
        <ArrowLeft size={16} />
        Seu treino
      </Link>
      <div className="workout-top">
        <div>
          <p className="eyebrow">{division.name}</p>
          <h1>Foco na próxima série.</h1>
        </div>
        <span className="workout-clock">
          <Clock3 size={18} />
          {elapsed} min
        </span>
      </div>
      <div className="workout-progress">
        <div>
          <span>
            {done} de {expected} séries realizadas
          </span>
          <strong>{Math.round((done / expected) * 100)}%</strong>
        </div>
        <progress value={done} max={expected} />
      </div>
      {pending && (
        <div className="pending-record" role="status">
          <strong>Há uma série aguardando confirmação.</strong>
          <p>Os valores estão neste aparelho. Reenvie antes de continuar.</p>
          <button
            className="btn primary"
            disabled={busy}
            onClick={() => record(pending)}
          >
            <RotateCcw size={17} />
            Tentar novamente
          </button>
        </div>
      )}
      <div className="workout-layout">
        <section className="execution">
          <div className="exercise-hero">
            <div className="exercise-position">
              <span>
                Exercício {current.exercise + 1} de {division.exercises.length}
              </span>
              <span>{e.muscle || "Prescrição do professor"}</span>
            </div>
            <h2>{e.name}</h2>
            <div className="execution-prescription">
              <span>
                <Dumbbell size={17} />
                {prescriptionText(e)}
              </span>
              <span>
                <Timer size={17} />
                {e.rest}s de descanso
              </span>
            </div>
            {e.mode !== "bodyweight" && (
              <p className="suggested-load">
                Carga sugerida{" "}
                <strong>{e.load === null ? "livre" : `${e.load} kg`}</strong>
              </p>
            )}
          </div>
          <div className="execution-body">
            <MovementGuide
              key={e.id}
              name={e.name}
              instructions={e.instructions}
              mediaUrl={e.mediaUrl}
            />
            {e.notes && (
              <div className="teacher-note">
                <strong>Orientação do professor</strong>
                <p>{e.notes}</p>
              </div>
            )}
            <p className="last-record">
              <HistoryIcon />
              Último registro:{" "}
              {last
                ? e.mode === "time"
                  ? `${last.seconds}s`
                  : `${last.reps} rep · ${last.load ?? 0} kg`
                : "este é seu primeiro registro"}
            </p>
            <div className="series-list" aria-label="Séries deste exercício">
              {Array.from({ length: e.sets }, (_, i) => {
                const l = logs.find(
                  (l) => l.prescription_id === e.id && l.set_number === i + 1,
                );
                return (
                  <button
                    key={i}
                    className={`series-row ${current.set === i + 1 ? "current" : ""} ${l?.status || ""}`}
                    onClick={() =>
                      setSelection({ exercise: current.exercise, set: i + 1 })
                    }
                  >
                    <span className="set-circle">
                      {l?.status === "done" ? <Check size={16} /> : i + 1}
                    </span>
                    <span>Série {i + 1}</span>
                    <strong>
                      {l
                        ? l.status === "skipped"
                          ? "Pulada"
                          : e.mode === "time"
                            ? `${l.seconds}s`
                            : `${l.reps} rep · ${l.load ?? 0} kg`
                        : "A realizar"}
                    </strong>
                    {l && <span className="edit-label">Corrigir</span>}
                  </button>
                );
              })}
            </div>
            <form
              key={`${e.id}:${current.set}:${log?.updated_at || "new"}`}
              onSubmit={submit}
              className="set-form"
            >
              <div className="set-form-heading">
                <h3>
                  {log ? "Corrigir" : "Registrar"} série {current.set}
                </h3>
                <span>Valores realizados</span>
              </div>
              <div className="set-inputs">
                {e.mode === "time" ? (
                  <label>
                    Duração (segundos)
                    <input
                      name="seconds"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={86400}
                      required
                      defaultValue={log?.seconds ?? e.seconds}
                    />
                  </label>
                ) : (
                  <>
                    <label>
                      Repetições
                      <input
                        name="reps"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={1000}
                        required
                        defaultValue={log?.reps ?? e.repsMin}
                      />
                    </label>
                    {e.mode !== "bodyweight" ? (
                      <label>
                        Carga realizada (kg)
                        <input
                          name="load"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={10000}
                          step="0.5"
                          required
                          defaultValue={log?.load ?? last?.load ?? e.load ?? 0}
                        />
                      </label>
                    ) : (
                      <div className="bodyweight-label">
                        <Dumbbell size={22} />
                        <span>Peso corporal</span>
                      </div>
                    )}
                  </>
                )}
              </div>
              <div className="set-actions">
                <button className="btn primary" disabled={busy || !!pending}>
                  <CheckCircle2 size={20} />
                  {busy
                    ? "Salvando…"
                    : log
                      ? "Salvar correção"
                      : "Concluir série"}
                </button>
                <button
                  className="btn secondary"
                  type="button"
                  disabled={busy || !!pending}
                  onClick={() =>
                    record({
                      sessionId: s.id,
                      prescriptionId: e.id,
                      number: current.set,
                      status: "skipped",
                      reps: null,
                      load: null,
                      seconds: null,
                    })
                  }
                >
                  <SkipForward size={18} />
                  Pular
                </button>
              </div>
            </form>
            {rest > 0 && (
              <div
                className="rest-timer"
                role="timer"
                aria-label="Tempo de descanso"
              >
                <Timer size={22} />
                <div>
                  <span>Respire. Você está evoluindo.</span>
                  <strong>
                    {Math.floor(rest / 60)
                      .toString()
                      .padStart(2, "0")}
                    :{(rest % 60).toString().padStart(2, "0")}
                  </strong>
                </div>
                <button
                  className="text-btn"
                  disabled={busy}
                  onClick={() => mutate("sessions/rest", { id: s.id })}
                >
                  Encerrar descanso
                </button>
              </div>
            )}
          </div>
        </section>
        <aside className="workout-checklist">
          <h2>Seu percurso</h2>
          {division.exercises.map((ex, i) => {
            const n = logs.filter((l) => l.prescription_id === ex.id).length;
            return (
              <button
                key={ex.id}
                className={i === current.exercise ? "active" : ""}
                onClick={() => {
                  const first =
                    Array.from({ length: ex.sets }, (_, j) => j + 1).find(
                      (num) =>
                        !logs.some(
                          (l) =>
                            l.prescription_id === ex.id && l.set_number === num,
                        ),
                    ) || 1;
                  setSelection({ exercise: i, set: first });
                }}
              >
                <span className="checklist-order">
                  {n === ex.sets ? <Check size={17} /> : i + 1}
                </span>
                <span className="grow">
                  <strong>{ex.name}</strong>
                  <small>
                    {n}/{ex.sets} séries registradas
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
            );
          })}
          <div className="finish-workout">
            <p>
              {remaining
                ? `${remaining} séries ainda não registradas`
                : "Todas as séries foram registradas."}
            </p>
            <button
              className="btn secondary full"
              disabled={busy || !!pending}
              onClick={async () => {
                if (
                  remaining &&
                  !confirm(
                    `Ainda há ${remaining} séries pendentes. Finalizar mesmo assim? As séries pendentes ficarão sem registro.`,
                  )
                )
                  return;
                if (
                  await mutate(
                    "sessions/finish",
                    { id: s.id, confirm: remaining > 0 },
                    "Treino concluído.",
                  )
                )
                  router.refresh();
              }}
            >
              <Flame size={18} />
              Finalizar treino
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
function HistoryIcon() {
  return <RotateCcw size={15} aria-hidden="true" />;
}
