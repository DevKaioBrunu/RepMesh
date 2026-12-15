"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  Copy,
  Eye,
  GripVertical,
  Library,
  Plus,
  Save,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import {
  blankDraft,
  copyDraft,
  days,
  prescription,
  prescriptionText,
  type Exercise,
  type Draft,
  type Plan,
  type Prescription,
} from "@/domains/types";
import { draftSchema } from "@/domains/validation";
import type { PageProps } from "./app";
import { Badge, Empty, Modal } from "./ui";
export function Editor({
  data,
  mutate,
  busy,
  planId,
  template,
}: PageProps & { planId: string; template: boolean }) {
  const existing = data.plans.find(
    (p) => p.id === planId && p.is_template === template,
  );
  const params = useSearchParams(),
    router = useRouter();
  const [draft, setDraft] = useState<Draft>(() =>
    existing ? structuredClone(existing.draft) : blankDraft(),
  );
  const [saved, setSaved] = useState<Plan | undefined>(existing),
    [relationship, setRelationship] = useState(
      existing?.relationship_id || params.get("aluno") || "",
    ),
    [active, setActive] = useState(0),
    [dirty, setDirty] = useState(false),
    [preview, setPreview] = useState(false),
    [library, setLibrary] = useState(false),
    [query, setQuery] = useState(""),
    [muscle, setMuscle] = useState(""),
    [equipment, setEquipment] = useState(""),
    [picked, setPicked] = useState<Exercise[]>([]),
    [page, setPage] = useState(1),
    [catalog, setCatalog] = useState<{items: Exercise[]; total: number; pageSize: number; muscles: string[]; equipment: string[]} | null>(null),
    [catalogError, setCatalogError] = useState(""),
    [catalogLoading, setCatalogLoading] = useState(true),
    [retryCatalog, setRetryCatalog] = useState(0),
    [errors, setErrors] = useState<string[]>([]),
    [backup, setBackup] = useState<Draft | null>(() => {
      try {
        if (typeof window !== "undefined") {
          const raw = localStorage.getItem(
            `atlas-draft:${data.profile.id}:${planId}`,
          );
          if (raw) {
            const parsed = JSON.parse(raw);
            if (draftSchema.safeParse(parsed).success) return parsed;
          }
        }
      } catch {}
      return null;
    });
  const drag = useRef<number | null>(null);
  const key = `atlas-draft:${data.profile.id}:${planId}`;
  useEffect(() => {
    if (dirty) {
      try {
        localStorage.setItem(key, JSON.stringify(draft));
      } catch {
        /* o aviso de não salvo continua visível */
      }
    }
  }, [draft, dirty, key]);
  useEffect(() => {
    if (!dirty) return;
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    const leave = (e: MouseEvent) => {
      const link = (e.target as Element).closest("a");
      if (
        link?.href &&
        new URL(link.href).pathname !== window.location.pathname &&
        !confirm(
          "Você tem alterações não salvas. Sair do editor? Uma cópia de recuperação pode estar disponível neste aparelho.",
        )
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", leave, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", leave, true);
    };
  }, [dirty]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setCatalogLoading(true);
      setCatalogError("");
      try {
        const params = new URLSearchParams({ query, muscle, equipment, page: String(page) });
        const response = await fetch(`/api/exercises/search?${params}`, { signal: controller.signal, cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Não foi possível carregar os exercícios.");
        if (!controller.signal.aborted) {
          const last = Math.max(1, Math.ceil(body.total / body.pageSize));
          if (page > last) setPage(last); else setCatalog(body);
        }
      } catch (error) {
        if (!controller.signal.aborted) setCatalogError(error instanceof Error ? error.message : "Falha de conexão.");
      } finally {
        if (!controller.signal.aborted) setCatalogLoading(false);
      }
    }, 200);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [query, muscle, equipment, page, retryCatalog]);
  if (planId !== "nova" && !existing)
    return (
      <Empty
        title="Ficha indisponível"
        text="Ela não existe ou você não tem acesso a este acompanhamento."
        action={
          <Link className="btn secondary" href="/fichas">
            Voltar para fichas
          </Link>
        }
      />
    );
  function update(next: Draft) {
    setDraft(next);
    setDirty(true);
    setErrors([]);
  }
  const division = draft.divisions[active] || draft.divisions[0];
  function changeExercise(index: number, patch: Partial<Prescription>) {
    update({
      ...draft,
      divisions: draft.divisions.map((d, i) =>
        i === active
          ? {
              ...d,
              exercises: d.exercises.map((e, n) =>
                n === index ? { ...e, ...patch } : e,
              ),
            }
          : d,
      ),
    });
  }
  function move(from: number, to: number) {
    if (to < 0 || to >= division.exercises.length) return;
    const rows = [...division.exercises];
    const [row] = rows.splice(from, 1);
    rows.splice(to, 0, row);
    update({
      ...draft,
      divisions: draft.divisions.map((d, i) =>
        i === active ? { ...d, exercises: rows } : d,
      ),
    });
  }
  function addExercises() {
    const rows = picked.map(prescription);
    update({
      ...draft,
      divisions: draft.divisions.map((d, i) =>
        i === active ? { ...d, exercises: [...d.exercises, ...rows] } : d,
      ),
    });
    setPicked([]);
    setLibrary(false);
  }
  async function save(): Promise<Plan | null> {
    const result = draftSchema.safeParse(draft);
    if (!result.success) {
      setErrors(
        result.error.issues.map((i) => `${i.path.join(" › ")}: ${i.message}`),
      );
      return null;
    }
    if (!template && !relationship) {
      setErrors(["Selecione o aluno que receberá esta ficha."]);
      return null;
    }
    const r = await mutate<Plan>(
      "plans/save",
      {
        id: saved?.id || null,
        relationshipId: template ? null : relationship,
        isTemplate: template,
        draft,
        revision: saved?.revision || 0,
      },
      "Rascunho salvo.",
    );
    if (!r) return null;
    setSaved(r.data);
    setDirty(false);
    setBackup(null);
    localStorage.removeItem(key);
    if (!saved)
      window.history.replaceState(
        null,
        "",
        `/${template ? "modelos" : "fichas"}/${r.data.id}`,
      );
    return r.data;
  }
  async function publish() {
    if (draft.divisions.some((d) => !d.exercises.length)) {
      setErrors(
        draft.divisions
          .filter((d) => !d.exercises.length)
          .map((d) => `Inclua ao menos um exercício em ${d.name}.`),
      );
      return;
    }
    const p = await save();
    if (
      p &&
      confirm(
        "Publicar esta ficha? Ela ficará disponível para o aluno. Sessões já iniciadas manterão a versão anterior.",
      )
    )
      await mutate(
        "plans/publish",
        { id: p.id, revision: p.revision },
        "Ficha publicada. Vale a partir do próximo treino iniciado.",
      );
  }
  const items = catalog?.items ?? [];
  return (
    <div className="editor">
      <Link className="back-link" href={template ? "/modelos" : "/fichas"}>
        <ArrowLeft size={16} /> {template ? "Modelos" : "Fichas de treino"}
      </Link>
      <div className="editor-heading">
        <div>
          <p className="eyebrow">
            {template ? "Seu método, reutilizável" : "Prescrição de treino"}
          </p>
          <h1>
            {saved ? "Editar" : "Criar"} {template ? "modelo" : "ficha"}
          </h1>
          <p className="save-state" role="status">
            <span className={dirty ? "unsaved" : "saved"} />
            {busy
              ? "Salvando…"
              : dirty
                ? "Alterações não salvas · recuperação neste aparelho"
                : saved
                  ? "Rascunho salvo"
                  : "Novo rascunho"}
          </p>
        </div>
        <div className="editor-actions">
          <button className="btn secondary" onClick={() => setPreview(true)}>
            <Eye size={17} />
            Prévia
          </button>
          <button
            className="btn secondary"
            disabled={busy || saved?.archived}
            onClick={save}
          >
            <Save size={17} />
            Salvar rascunho
          </button>
          {!template && (
            <button
              className="btn primary"
              disabled={busy || saved?.archived}
              onClick={publish}
            >
              <Send size={17} />
              Publicar ficha
            </button>
          )}
        </div>
      </div>
      {backup && (
        <div className="recovery">
          <div>
            <strong>Há uma edição recuperável neste aparelho.</strong>
            <p>Restaure para revisar antes de salvar no acompanhamento.</p>
          </div>
          <button
            className="btn secondary"
            onClick={() => {
              setDraft(backup);
              setDirty(true);
              setActive(0);
              setBackup(null);
            }}
          >
            Recuperar edição
          </button>
          <button
            className="text-btn"
            onClick={() => {
              localStorage.removeItem(key);
              setBackup(null);
            }}
          >
            Descartar cópia
          </button>
        </div>
      )}
      {errors.length > 0 && (
        <div className="inline-error" role="alert">
          <strong>Confira a prescrição</strong>
          <ul>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      <section className="panel editor-meta">
        <div className="form-grid three">
          <label className="title-field">
            Título da ficha
            <input
              value={draft.title}
              onChange={(e) => update({ ...draft, title: e.target.value })}
              maxLength={120}
            />
          </label>
          {!template && (
            <label>
              Aluno
              <select
                disabled={!!saved}
                value={relationship}
                onChange={(e) => {
                  setRelationship(e.target.value);
                  setDirty(true);
                }}
              >
                <option value="">Selecione um aluno</option>
                {data.relationships
                  .filter((r) => r.status !== "ended")
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.display_name}
                      {r.status === "pending"
                        ? " • aguardando confirmação"
                        : ""}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label>
            Objetivo
            <input
              value={draft.objective}
              onChange={(e) => update({ ...draft, objective: e.target.value })}
            />
          </label>
        </div>
        <details>
          <summary>
            Vigência, experiência e orientações
            <ChevronDown size={16} />
          </summary>
          <div className="form-grid three">
            <label>
              Experiência
              <select
                value={draft.level}
                onChange={(e) => update({ ...draft, level: e.target.value })}
              >
                <option>Iniciante</option>
                <option>Intermediário</option>
                <option>Avançado</option>
              </select>
            </label>
            <label>
              Início (opcional)
              <input
                type="date"
                value={draft.startDate}
                onChange={(e) =>
                  update({ ...draft, startDate: e.target.value })
                }
              />
            </label>
            <label>
              Fim (opcional)
              <input
                type="date"
                value={draft.endDate}
                onChange={(e) => update({ ...draft, endDate: e.target.value })}
              />
            </label>
          </div>
          <label>
            Orientações gerais
            <textarea
              value={draft.notes}
              onChange={(e) => update({ ...draft, notes: e.target.value })}
              rows={2}
            />
          </label>
          {!saved && data.plans.some((p) => p.is_template && !p.archived) && (
            <label>
              Usar um modelo
              <select
                defaultValue=""
                onChange={(e) => {
                  const p = data.plans.find((p) => p.id === e.target.value);
                  if (
                    p &&
                    confirm(
                      "Substituir a edição atual por uma cópia deste modelo?",
                    )
                  ) {
                    update(copyDraft(p.draft));
                    setActive(0);
                  }
                }}
              >
                <option value="">Começar do zero</option>
                {data.plans
                  .filter((p) => p.is_template && !p.archived)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.draft.title}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </details>
      </section>
      <div className="editor-layout">
        <section className="prescription-panel">
          <div
            className="division-tabs"
            role="tablist"
            aria-label="Divisões do treino"
          >
            {draft.divisions.map((d, i) => (
              <button
                role="tab"
                aria-selected={i === active}
                key={d.id}
                className={i === active ? "active" : ""}
                onClick={() => {
                  setActive(i);
                  setPicked([]);
                }}
              >
                {d.name.split(" • ")[0] || `Treino ${i + 1}`}
                <small>{d.exercises.length}</small>
              </button>
            ))}
            <button
              className="add-tab"
              onClick={() => {
                update({
                  ...draft,
                  divisions: [
                    ...draft.divisions,
                    {
                      id: crypto.randomUUID(),
                      name: `${String.fromCharCode(65 + draft.divisions.length)} • Novo treino`,
                      days: [],
                      exercises: [],
                    },
                  ],
                });
                setActive(draft.divisions.length);
              }}
            >
              <Plus size={16} />
              Divisão
            </button>
          </div>
          <div className="division-header">
            <label>
              Nome da divisão
              <input
                value={division.name}
                onChange={(e) =>
                  update({
                    ...draft,
                    divisions: draft.divisions.map((d, i) =>
                      i === active ? { ...d, name: e.target.value } : d,
                    ),
                  })
                }
              />
            </label>
            <div className="row-actions">
              <button
                className="icon-btn"
                aria-label="Duplicar divisão"
                onClick={() => {
                  const d = copyDraft({ ...draft, divisions: [division] })
                    .divisions[0];
                  d.name += " (cópia)";
                  update({ ...draft, divisions: [...draft.divisions, d] });
                  setActive(draft.divisions.length);
                }}
              >
                <Copy size={17} />
              </button>
              <button
                className="icon-btn danger"
                disabled={draft.divisions.length === 1}
                aria-label="Excluir divisão"
                onClick={() => {
                  if (
                    confirm(
                      "Excluir esta divisão e suas prescrições do rascunho?",
                    )
                  ) {
                    update({
                      ...draft,
                      divisions: draft.divisions.filter((_, i) => i !== active),
                    });
                    setActive(0);
                  }
                }}
              >
                <Trash2 size={17} />
              </button>
            </div>
          </div>
          <div className="week-days">
            <span>Dias opcionais</span>
            {days.map((day, i) => (
              <button
                className={division.days.includes(i) ? "chosen" : ""}
                key={day}
                aria-pressed={division.days.includes(i)}
                onClick={() =>
                  update({
                    ...draft,
                    divisions: draft.divisions.map((d, n) =>
                      n === active
                        ? {
                            ...d,
                            days: d.days.includes(i)
                              ? d.days.filter((day) => day !== i)
                              : [...d.days, i],
                          }
                        : d,
                    ),
                  })
                }
              >
                {day}
              </button>
            ))}
          </div>
          <div className="division-summary">
            <span>{division.exercises.length} exercícios</span>
            <span>
              {division.exercises.reduce((n, e) => n + e.sets, 0)} séries
            </span>
            <button
              className="text-btn library-toggle"
              onClick={() => setLibrary(true)}
            >
              <Library size={17} />
              Adicionar exercícios
            </button>
          </div>
          <div className="prescription-rows">
            {!division.exercises.length ? (
              <Empty
                title="Dê forma a este treino"
                text="Selecione vários movimentos na biblioteca e adicione de uma vez."
                action={
                  <button
                    className="btn secondary"
                    onClick={() => setLibrary(true)}
                  >
                    <Plus size={17} />
                    Abrir biblioteca
                  </button>
                }
              />
            ) : (
              division.exercises.map((e, i) => (
                <article
                  className="prescription-row"
                  key={e.id}
                  draggable
                  onDragStart={() => {
                    drag.current = i;
                  }}
                  onDragOver={(ev) => ev.preventDefault()}
                  onDrop={(ev) => {
                    ev.preventDefault();
                    if (drag.current !== null) move(drag.current, i);
                    drag.current = null;
                  }}
                >
                  <div className="prescription-row-head">
                    <GripVertical
                      size={16}
                      className="drag-handle"
                      aria-hidden="true"
                    />
                    <span className="exercise-order">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <div className="grow">
                      <h3>{e.name}</h3>
                      <span className="muted small-text">
                        {
                          data.exercises.find((ex) => ex.id === e.exerciseId)
                            ?.muscle
                        }
                      </span>
                    </div>
                    <div className="row-actions">
                      <button
                        className="icon-btn"
                        aria-label={`Subir ${e.name}`}
                        disabled={i === 0}
                        onClick={() => move(i, i - 1)}
                      >
                        <ArrowUp size={16} />
                      </button>
                      <button
                        className="icon-btn"
                        aria-label={`Descer ${e.name}`}
                        disabled={i === division.exercises.length - 1}
                        onClick={() => move(i, i + 1)}
                      >
                        <ArrowDown size={16} />
                      </button>
                      <button
                        className="icon-btn"
                        aria-label={`Duplicar ${e.name}`}
                        onClick={() =>
                          update({
                            ...draft,
                            divisions: draft.divisions.map((d, n) =>
                              n === active
                                ? {
                                    ...d,
                                    exercises: [
                                      ...d.exercises.slice(0, i + 1),
                                      { ...e, id: crypto.randomUUID() },
                                      ...d.exercises.slice(i + 1),
                                    ],
                                  }
                                : d,
                            ),
                          })
                        }
                      >
                        <Copy size={16} />
                      </button>
                      <button
                        className="icon-btn danger"
                        aria-label={`Remover ${e.name}`}
                        onClick={() =>
                          update({
                            ...draft,
                            divisions: draft.divisions.map((d, n) =>
                              n === active
                                ? {
                                    ...d,
                                    exercises: d.exercises.filter(
                                      (_, j) => j !== i,
                                    ),
                                  }
                                : d,
                            ),
                          })
                        }
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                  <div className="prescription-fields">
                    <label>
                      Tipo
                      <select
                        aria-label={`Tipo de ${e.name}`}
                        value={e.mode}
                        onChange={(ev) =>
                          changeExercise(i, {
                            mode: ev.target.value as Prescription["mode"],
                          })
                        }
                      >
                        <option value="reps">Repetições</option>
                        <option value="time">Duração</option>
                        <option value="bodyweight">Peso corporal</option>
                      </select>
                    </label>
                    <label>
                      Séries
                      <input
                        aria-label={`Séries de ${e.name}`}
                        type="number"
                        min={1}
                        max={20}
                        value={e.sets}
                        onChange={(ev) =>
                          changeExercise(i, { sets: Number(ev.target.value) })
                        }
                      />
                    </label>
                    {e.mode === "time" ? (
                      <label>
                        Duração (s)
                        <input
                          aria-label={`Duração de ${e.name}`}
                          type="number"
                          min={1}
                          value={e.seconds}
                          onChange={(ev) =>
                            changeExercise(i, {
                              seconds: Number(ev.target.value),
                            })
                          }
                        />
                      </label>
                    ) : (
                      <label>
                        Repetições
                        <div className="rep-range">
                          <input
                            aria-label={`Repetições mínimas de ${e.name}`}
                            type="number"
                            min={1}
                            value={e.repsMin}
                            onChange={(ev) =>
                              changeExercise(i, {
                                repsMin: Number(ev.target.value),
                              })
                            }
                          />
                          <span>a</span>
                          <input
                            aria-label={`Repetições máximas de ${e.name}`}
                            type="number"
                            min={1}
                            value={e.repsMax}
                            onChange={(ev) =>
                              changeExercise(i, {
                                repsMax: Number(ev.target.value),
                              })
                            }
                          />
                        </div>
                      </label>
                    )}
                    {e.mode !== "bodyweight" && (
                      <label>
                        Carga sugerida (kg)
                        <input
                          aria-label={`Carga sugerida de ${e.name}`}
                          type="number"
                          min={0}
                          max={10000}
                          step="0.5"
                          placeholder="Livre"
                          value={e.load ?? ""}
                          onChange={(ev) =>
                            changeExercise(i, {
                              load:
                                ev.target.value === ""
                                  ? null
                                  : Number(ev.target.value),
                            })
                          }
                        />
                      </label>
                    )}
                    <label>
                      Descanso (s)
                      <input
                        aria-label={`Descanso de ${e.name}`}
                        type="number"
                        min={0}
                        max={3600}
                        value={e.rest}
                        onChange={(ev) =>
                          changeExercise(i, { rest: Number(ev.target.value) })
                        }
                      />
                    </label>
                  </div>
                  <label className="exercise-note">
                    Orientação
                    <input
                      aria-label={`Orientação de ${e.name}`}
                      placeholder="Ex.: controle a descida e mantenha a postura"
                      value={e.notes}
                      onChange={(ev) =>
                        changeExercise(i, { notes: ev.target.value })
                      }
                    />
                  </label>
                </article>
              ))
            )}
          </div>
          {division.exercises.length > 0 && (
            <button
              className="btn dashed full"
              onClick={() => setLibrary(true)}
            >
              <Plus size={18} />
              Adicionar exercícios à divisão
            </button>
          )}
        </section>
        <aside className={`library-panel ${library ? "mobile-open" : ""}`}>
          <div className="panel-heading">
            <h2>
              <Library size={20} />
              Biblioteca
            </h2>
            <button
              className="icon-btn library-close"
              aria-label="Fechar biblioteca"
              onClick={() => setLibrary(false)}
            >
              <X size={20} />
            </button>
          </div>
          <div className="library-controls">
            <label className="search">
              <Search size={17} />
              <input
                placeholder="Buscar exercício"
                aria-label="Buscar na biblioteca"
                value={query}
                onChange={(e) => { setCatalogLoading(true); setPage(1); setQuery(e.target.value); }}
              />
            </label>
            <div className="form-grid">
              <select
                aria-label="Filtrar grupo muscular"
                value={muscle}
                onChange={(e) => { setCatalogLoading(true); setPage(1); setMuscle(e.target.value); }}
              >
                <option value="">Todos os grupos</option>
                {(catalog?.muscles ?? []).map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              <select
                aria-label="Filtrar equipamento"
                value={equipment}
                onChange={(e) => { setCatalogLoading(true); setPage(1); setEquipment(e.target.value); }}
              >
                <option value="">Equipamentos</option>
                {(catalog?.equipment ?? []).map(
                  (m) => (
                    <option key={m}>{m}</option>
                  ),
                )}
              </select>
            </div>
          </div>
          <div className="library-items">
            {catalogLoading ? <p role="status">Carregando exercícios…</p> : catalogError ? <div role="alert"><p>{catalogError}</p><button className="btn secondary" onClick={() => setRetryCatalog((n) => n + 1)}>Tentar novamente</button></div> : items.map((e) => (
              <label
                className={`library-item ${picked.some((item) => item.id === e.id) ? "picked" : ""}`}
                key={e.id}
              >
                <input
                  type="checkbox"
                  checked={picked.some((item) => item.id === e.id)}
                  onChange={() =>
                    setPicked(
                      picked.some((item) => item.id === e.id)
                        ? picked.filter((item) => item.id !== e.id)
                        : [...picked, e],
                    )
                  }
                />
                <div>
                  <strong>{e.name}</strong>
                  <small>
                    {e.muscle} · {e.equipment}
                  </small>
                </div>
              </label>
            ))}
            {!catalogLoading && !catalogError && !items.length && (
              <p className="muted">
                Nenhum movimento encontrado. Ajuste os filtros.
              </p>
            )}
          </div>
          {catalog && !catalogError && <div className="library-pagination" aria-label="Paginação da biblioteca">
            <button className="btn secondary" disabled={page <= 1 || catalogLoading} onClick={() => { setCatalogLoading(true); setPage((n) => n - 1); }}>Anterior</button>
            <span>Página {page} de {Math.max(1, Math.ceil(catalog.total / catalog.pageSize))}</span>
            <button className="btn secondary" disabled={page * catalog.pageSize >= catalog.total || catalogLoading} onClick={() => { setCatalogLoading(true); setPage((n) => n + 1); }}>Próxima</button>
          </div>}
          <div className="library-footer">
            <button
              className="btn primary full"
              disabled={!picked.length}
              onClick={addExercises}
            >
              <Plus size={18} />
              Adicionar {picked.length ? `(${picked.length})` : ""}
            </button>
            <small>Selecione vários movimentos de uma vez.</small>
          </div>
        </aside>
      </div>
      {saved && !saved.archived && (
        <div className="editor-bottom">
          <p className="muted">
            {saved.published_version_id
              ? "Uma revisão publicada vale para os próximos treinos."
              : "O rascunho fica visível somente para você."}
          </p>
          <button
            className="text-btn danger"
            disabled={busy}
            onClick={async () => {
              if (
                confirm(
                  "Arquivar esta ficha? Ela deixa de aparecer para novos treinos. Sessões e histórico serão preservados.",
                )
              )
                if (
                  await mutate(
                    "plans/archive",
                    { id: saved.id },
                    "Ficha arquivada.",
                  )
                ) {
                  setDirty(false);
                  router.push(template ? "/modelos" : "/fichas");
                }
            }}
          >
            Arquivar {template ? "modelo" : "ficha"}
          </button>
        </div>
      )}
      {preview && (
        <Modal
          title="Assim seu aluno vai receber"
          onClose={() => setPreview(false)}
        >
          <div className="student-preview">
            <Badge status="draft" />
            <h2>{draft.title}</h2>
            <p className="muted">
              {draft.objective} · {draft.level}
            </p>
            {draft.notes && <p>{draft.notes}</p>}
            {draft.divisions.map((d) => (
              <section key={d.id}>
                <h3>{d.name}</h3>
                <p className="muted">
                  {d.days.length
                    ? d.days.map((i) => days[i]).join(", ")
                    : "Dia livre"}
                </p>
                {d.exercises.map((e) => (
                  <div className="preview-exercise" key={e.id}>
                    <strong>{e.name}</strong>
                    <p>
                      {prescriptionText(e)} · {e.rest}s de descanso
                    </p>
                    <small>
                      Carga sugerida:{" "}
                      {e.load === null ? "livre" : `${e.load} kg`}
                    </small>
                    {e.notes && <p>{e.notes}</p>}
                  </div>
                ))}
              </section>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
