"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ClipboardList,
  Copy,
  Dumbbell,
  Filter,
  Plus,
  Search,
  Send,
  Users,
} from "lucide-react";
import type { PageProps } from "./app";
import { brand, photoUpdatedEvent } from "@/lib/brand";
import { validCPF } from "@/domains/validation";
import { Avatar, Badge, Empty, Head, Modal, TextLink, date } from "./ui";
import {
  copyDraft,
  sessionDivision,
  sessionSummary,
  type Exercise,
  type Plan,
  type Relationship,
} from "@/domains/types";
export function Dashboard({ data }: PageProps) {
  const active = data.relationships.filter((r) => r.status !== "ended"),
    plans = data.plans.filter((p) => !p.is_template && !p.archived),
    completed = data.sessions
      .filter((s) => s.status === "completed")
      .sort((a, b) => b.started_at.localeCompare(a.started_at)),
    drafts = plans.filter((p) => !p.published_version_id);
  return (
    <>
      <Head
        eyebrow={new Date().toLocaleDateString("pt-BR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "America/Fortaleza",
        })}
        title={`Vamos em frente, ${data.profile.name.split(" ")[0]}.`}
        text="Seu acompanhamento, de perto. Cada treino conta."
        action={
          <Link className="btn primary" href="/fichas/nova">
            <Plus size={18} />
            Criar ficha
          </Link>
        }
      />
      <section className="overview-banner">
        <div>
          <div className="banner-tag">
            <span className="live-dot" />
            Seu espaço de prescrição
          </div>
          <h2>
            Menos planilhas.
            <br />
            Mais evolução.
          </h2>
          <p>
            Organize os treinos. Acompanhe a execução.
            <br />
            Esteja presente em cada conquista.
          </p>
          <Link href="/fichas" className="btn subtle">
            Organizar minhas fichas
            <ArrowRight size={17} />
          </Link>
        </div>
        <div className="banner-art" aria-hidden="true">
          <span>{brand.name[0]}</span>
          <Dumbbell size={128} strokeWidth={1.1} />
        </div>
      </section>
      <section className="stats" aria-label="Resumo do acompanhamento">
        {[
          {
            label: "Alunos no acompanhamento",
            value: active.length,
            icon: Users,
            sub: `${active.filter((r) => r.status === "pending").length} aguardando confirmação`,
          },
          {
            label: "Fichas publicadas",
            value: plans.filter((p) => p.published_version_id).length,
            icon: ClipboardList,
            sub: "Disponíveis para seus alunos",
          },
          {
            label: "Rascunhos em construção",
            value: drafts.length,
            icon: BookOpen,
            sub: "Continue de onde parou",
          },
          {
            label: "Treinos concluídos",
            value: completed.length,
            icon: Dumbbell,
            sub: "Registros do seu acompanhamento",
          },
        ].map((s) => (
          <article className="stat" key={s.label}>
            <div>
              <span>{s.label}</span>
              <s.icon size={19} />
            </div>
            <strong>{s.value.toString().padStart(2, "0")}</strong>
            <small>{s.sub}</small>
          </article>
        ))}
      </section>
      <div className="dashboard-grid">
        <section className="panel no-padding">
          <div className="panel-heading">
            <h2>Seus alunos</h2>
            <TextLink href="/alunos">Ver todos</TextLink>
          </div>
          {active.length ? (
            <div className="student-list">
              {active.slice(0, 5).map((r) => (
                <Link
                  href={`/alunos?aluno=${r.id}`}
                  key={r.id}
                  className="student-list-row"
                >
                  <Avatar name={r.display_name} />
                  <div className="grow">
                    <strong>{r.display_name}</strong>
                    <small>
                      {r.objective || "Objetivo ainda não definido"}
                    </small>
                  </div>
                  <Badge status={r.status} />
                  <ArrowUpRight size={18} />
                </Link>
              ))}
            </div>
          ) : (
            <Empty
              title="Seu primeiro aluno começa aqui"
              text="Cadastre um aluno e prepare a primeira ficha."
              action={
                <Link className="btn primary" href="/alunos">
                  <Plus size={17} />
                  Adicionar aluno
                </Link>
              }
            />
          )}
        </section>
        <section className="panel no-padding">
          <div className="panel-heading">
            <h2>Últimos treinos</h2>
            <TextLink href="/historico">Histórico</TextLink>
          </div>
          {completed.length ? (
            <div className="activity-list">
              {completed.slice(0, 4).map((s) => {
                const sum = sessionSummary(s, data.logs);
                return (
                  <Link
                    href={`/historico?sessao=${s.id}`}
                    key={s.id}
                    className="activity-row"
                  >
                    <span className="activity-icon">
                      <Check size={18} />
                    </span>
                    <div>
                      <strong>
                        {data.relationships.find(
                          (r) => r.id === s.relationship_id,
                        )?.display_name || "Aluno"}
                      </strong>
                      <p>
                        {sessionDivision(s, data.versions)?.name || "Treino"} ·{" "}
                        {sum.sets} séries
                      </p>
                      <small>
                        {date(s.started_at)} · {sum.minutes} min
                      </small>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <Empty
              title="A evolução vai aparecer aqui"
              text="Quando um aluno concluir um treino, você poderá acompanhar cada série."
            />
          )}
        </section>
      </div>
    </>
  );
}
export function Students(props: PageProps) {
  const router = useRouter();
  const { data, mutate, busy } = props;
  const params = useSearchParams();
  const selected = data.relationships.find((r) => r.id === params.get("aluno"));
  const [cpfResult, setCpfResult] = useState<string | null>(null);
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState("all"),
    [modal, setModal] = useState<Relationship | "new" | null>(null);
  const list = data.relationships.filter(
    (r) =>
      (status === "all" ? r.status !== "ended" : r.status === status) &&
      (/^\d[\d.\- ]*$/.test(query)
        ? r.id === cpfResult
        : r.display_name
            .toLocaleLowerCase()
            .includes(query.toLocaleLowerCase())),
  );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    const result =
      modal === "new"
        ? await mutate<string>(
            "students/direct",
            values,
            "Aluno cadastrado. O acesso por CPF já está disponível.",
          )
        : await mutate(
            "students/update",
            { ...values, id: modal?.id },
            "Cadastro atualizado.",
          );
    if (result) {
      if (modal === "new" && typeof result.data === "string") {
        const known = data.relationships.find((r) => r.id === result.data);
        setModal(known || null);
        router.push(`/alunos?aluno=${result.data}`);
      } else setModal(null);
    }
  }
  return (
    <>
      <Head
        title="Alunos"
        text="Pessoas diferentes. Um acompanhamento para cada uma."
        action={
          <button className="btn primary" onClick={() => setModal("new")}>
            <Plus size={18} />
            Adicionar aluno
          </button>
        }
      />
      <div className="toolbar">
        <label className="search">
          <Search size={18} />
          <input
            aria-label="Buscar aluno por nome ou CPF"
            placeholder="Buscar por nome ou CPF exato"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCpfResult(null);
            }}
          />
        </label>
        {validCPF(query) && (
          <button
            className="btn secondary"
            disabled={busy}
            onClick={async () => {
              const r = await mutate<string | null>("students/find", {
                cpf: query,
              });
              if (r) setCpfResult(r.data);
            }}
          >
            Buscar CPF
          </button>
        )}
        <label className="filter">
          <Filter size={17} />
          <select
            aria-label="Situação do aluno"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">Em acompanhamento</option>
            <option value="active">Ativos</option>
            <option value="pending">Aguardando confirmação</option>
            <option value="ended">Encerrados</option>
          </select>
        </label>
      </div>
      {selected && (
        <div className="panel selected-student">
          <Avatar name={selected.display_name} />
          <div className="grow">
            <h2>{selected.display_name}</h2>
            <p>
              {selected.objective || "Objetivo não informado"} ·{" "}
              {selected.level}
            </p>
          </div>
          <Link
            className="btn secondary"
            href={`/historico?aluno=${selected.id}`}
          >
            Ver histórico
          </Link>
          {selected.status === "pending" && (
            <button
              className="btn secondary"
              disabled={busy}
              onClick={async () => {
                if (
                  !confirm("Confirmar este aluno e liberar o acesso por CPF?")
                )
                  return;
                await mutate(
                  "students/confirm",
                  { id: selected.id },
                  "Aluno confirmado. Acesso por CPF liberado.",
                );
              }}
            >
              Confirmar cadastro
            </button>
          )}
          {selected.status !== "ended" && (
            <Link
              className="btn primary"
              href={`/fichas/nova?aluno=${selected.id}`}
            >
              Preparar ficha
            </Link>
          )}
        </div>
      )}
      {!list.length ? (
        <Empty
          title="Nenhum aluno por aqui"
          text="Adicione seu primeiro aluno ou ajuste a busca."
        />
      ) : (
        <section className="panel no-padding">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Aluno</th>
                  <th>Objetivo e nível</th>
                  <th>Situação</th>
                  <th>Acompanhamento</th>
                </tr>
              </thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link className="person" href={`/alunos?aluno=${r.id}`}>
                        <Avatar name={r.display_name} />
                        <strong>{r.display_name}</strong>
                      </Link>
                    </td>
                    <td>
                      <strong>{r.objective || "Não informado"}</strong>
                      <small>{r.level}</small>
                    </td>
                    <td>
                      <Badge status={r.status} />
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          className="text-btn"
                          onClick={() => setModal(r)}
                        >
                          Ver cadastro
                        </button>
                        {r.status !== "ended" && (
                          <Link
                            className="text-link"
                            href={`/fichas/nova?aluno=${r.id}`}
                          >
                            Criar ficha
                            <ArrowRight size={15} />
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {modal && (
        <Modal
          title={modal === "new" ? "Adicionar aluno" : modal.display_name}
          onClose={() => setModal(null)}
        >
          <form onSubmit={submit}>
            <p className="muted">
              {modal === "new"
                ? "Cadastre o aluno para liberar seu acesso por CPF."
                : "Atualize os dados deste acompanhamento."}
            </p>
            <label>
              Nome completo
              <input
                name="name"
                defaultValue={modal === "new" ? "" : modal.display_name}
                required
                minLength={2}
                maxLength={100}
              />
            </label>
            {modal === "new" && (
              <>
                <label>
                  CPF
                  <input
                    name="cpf"
                    inputMode="numeric"
                    required
                    minLength={11}
                    maxLength={14}
                    placeholder="000.000.000-00"
                    aria-describedby="cpf-help"
                  />
                </label>
                <small id="cpf-help">
                  Usado somente para identificar o vínculo. Não aparece na
                  ficha.
                </small>
              </>
            )}
            <div className="form-grid">
              <label>
                Objetivo
                <input
                  name="objective"
                  defaultValue={modal === "new" ? "" : modal.objective}
                  maxLength={500}
                />
              </label>
              <label>
                Experiência
                <select
                  name="level"
                  defaultValue={modal === "new" ? "Iniciante" : modal.level}
                >
                  <option>Iniciante</option>
                  <option>Intermediário</option>
                  <option>Avançado</option>
                </select>
              </label>
            </div>
            <button
              className="btn primary full"
              disabled={busy || (modal !== "new" && modal.status === "ended")}
            >
              {modal === "new" ? <Send size={17} /> : <Check size={17} />}{" "}
              {busy
                ? "Salvando…"
                : modal === "new"
                  ? "Cadastrar aluno"
                  : "Salvar cadastro"}
            </button>
          </form>
          {modal !== "new" && (
            <div className="detail-actions">
              {modal.status !== "ended" && (
                <button
                  className="text-btn danger"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      confirm(
                        "Encerrar este vínculo? O aluno perde acesso às fichas atuais deste acompanhamento. Sessões em andamento serão encerradas com os registros já salvos. A conta, o histórico e outros professores serão preservados.",
                      )
                    ) {
                      if (
                        await mutate(
                          "students/update",
                          {
                            id: modal.id,
                            name: modal.display_name,
                            objective: modal.objective,
                            level: modal.level,
                            end: true,
                          },
                          "Vínculo encerrado.",
                        )
                      )
                        setModal(null);
                    }
                  }}
                >
                  Encerrar vínculo
                </button>
              )}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
type CatalogResult = {
  items: Exercise[];
  total: number;
  page: number;
  pageSize: number;
  muscles: string[];
  equipment: string[];
  modalities: string[];
};
export function Exercises({ data, mutate, busy }: PageProps) {
  const [query, setQuery] = useState(""),
    [muscle, setMuscle] = useState(""),
    [equipment, setEquipment] = useState(""),
    [scope, setScope] = useState(""),
    [modality, setModality] = useState(""),
    [page, setPage] = useState(1),
    [result, setResult] = useState<CatalogResult | null>(null),
    [catalogError, setCatalogError] = useState(""),
    [loadingCatalog, setLoadingCatalog] = useState(true),
    [retry, setRetry] = useState(0),
    [modal, setModal] = useState<Exercise | "new" | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoadingCatalog(true);
      setCatalogError("");
      try {
        const params = new URLSearchParams({
          query,
          muscle,
          equipment,
          scope,
          modality,
          page: String(page),
        });
        const response = await fetch(`/api/exercises/search?${params}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const body = await response.json();
        if (!response.ok)
          throw new Error(
            body.error || "Não foi possível carregar os exercícios.",
          );
        if (!controller.signal.aborted) {
          const next = body as CatalogResult;
          if (page > Math.max(1, Math.ceil(next.total / next.pageSize))) {
            setPage(Math.max(1, Math.ceil(next.total / next.pageSize)));
            return;
          }
          setResult(next);
        }
      } catch (error) {
        if (!controller.signal.aborted)
          setCatalogError(
            error instanceof Error ? error.message : "Falha de conexão.",
          );
      } finally {
        if (!controller.signal.aborted) setLoadingCatalog(false);
      }
    }, 200);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, muscle, equipment, scope, modality, page, retry, data]);
  const items = result?.items ?? [];
  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const fields = Object.fromEntries(new FormData(ev.currentTarget));
    if (
      await mutate(
        "exercises/save",
        {
          ...fields,
          id: modal === "new" ? null : modal?.owner_id ? modal.id : null,
        },
        "Exercício salvo na sua biblioteca.",
      )
    )
      setModal(null);
  }
  return (
    <>
      <Head
        title="Biblioteca de exercícios"
        text="Uma boa prescrição começa com o movimento certo."
        action={
          <button className="btn primary" onClick={() => setModal("new")}>
            <Plus size={18} />
            Criar exercício
          </button>
        }
      />
      <div className="toolbar wrap catalog-toolbar">
        <label className="search">
          <Search size={18} />
          <input
            aria-label="Buscar exercício"
            value={query}
            onChange={(e) => {
              setPage(1);
              setQuery(e.target.value);
            }}
            placeholder="Buscar movimento"
          />
        </label>
        <select
          aria-label="Grupo muscular"
          value={muscle}
          onChange={(e) => {
            setPage(1);
            setMuscle(e.target.value);
          }}
        >
          <option value="">Todos os grupos</option>
          {(result?.muscles ?? []).map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <select
          aria-label="Equipamento"
          value={equipment}
          onChange={(e) => {
            setPage(1);
            setEquipment(e.target.value);
          }}
        >
          <option value="">Equipamentos</option>
          {(result?.equipment ?? []).map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <select
          aria-label="Origem"
          value={scope}
          onChange={(e) => {
            setPage(1);
            setScope(e.target.value);
          }}
        >
          <option value="">Toda a biblioteca</option>
          <option value="global">Globais</option>
          <option value="own">Meus exercícios</option>
        </select>
        <select
          aria-label="Modalidade"
          value={modality}
          onChange={(e) => {
            setPage(1);
            setModality(e.target.value);
          }}
        >
          <option value="">Modalidades</option>
          {(result?.modalities ?? []).map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </div>
      {loadingCatalog ? (
        <p role="status">Carregando exercícios…</p>
      ) : catalogError ? (
        <div role="alert">
          <p>{catalogError}</p>
          <button
            className="btn secondary"
            onClick={() => setRetry((n) => n + 1)}
          >
            Tentar novamente
          </button>
        </div>
      ) : (
        <>
          <p className="muted small-text">
            {result?.total ?? 0} movimentos disponíveis
          </p>
          {!items.length ? (
            <Empty
              title="Nenhum movimento encontrado"
              text="Ajuste os filtros ou crie seu exercício personalizado."
            />
          ) : (
            <div className="exercise-grid">
              {items.map((e) => (
                <article className="exercise-card" key={e.id}>
                  <div className="exercise-symbol">
                    <Dumbbell size={28} />
                    <span>{e.muscle}</span>
                  </div>
                  <div className="exercise-card-body">
                    <span className="tag">
                      {e.owner_id
                        ? "Personalizado"
                        : `Biblioteca ${brand.name}`}
                    </span>
                    <h2>{e.name}</h2>
                    <p className="muted">{e.equipment}</p>
                    <p className="instructions">{e.instructions}</p>
                    <button
                      className="btn secondary full"
                      onClick={() => setModal(e)}
                    >
                      {e.owner_id ? "Editar exercício" : "Ver e personalizar"}
                      <ArrowUpRight size={17} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
          {result && result.total > result.pageSize && (
            <nav
              className="catalog-pagination"
              aria-label="Páginas de exercícios"
            >
              <button
                className="btn secondary"
                disabled={page <= 1}
                onClick={() => setPage((n) => n - 1)}
              >
                Anterior
              </button>
              <span>
                Página {page} de {Math.ceil(result.total / result.pageSize)}
              </span>
              <button
                className="btn secondary"
                disabled={page * result.pageSize >= result.total}
                onClick={() => setPage((n) => n + 1)}
              >
                Próxima
              </button>
            </nav>
          )}
        </>
      )}
      {modal && (
        <Modal
          title={
            modal === "new"
              ? "Novo exercício"
              : modal.owner_id
                ? "Editar exercício"
                : "Personalizar uma cópia"
          }
          onClose={() => setModal(null)}
        >
          <form onSubmit={submit}>
            <label>
              Nome
              <input
                name="name"
                defaultValue={
                  modal === "new"
                    ? ""
                    : `${modal.name}${modal.owner_id ? "" : " (cópia)"}`
                }
                minLength={2}
                maxLength={120}
                required
              />
            </label>
            <div className="form-grid">
              <label>
                Grupo muscular
                <input
                  name="muscle"
                  defaultValue={modal === "new" ? "" : modal.muscle}
                  list="muscles"
                  required
                />
              </label>
              <label>
                Equipamento
                <input
                  name="equipment"
                  defaultValue={modal === "new" ? "" : modal.equipment}
                  list="equipment"
                  required
                />
              </label>
            </div>
            <datalist id="muscles">
              {[
                "Peito",
                "Costas",
                "Pernas",
                "Bíceps",
                "Tríceps",
                "Ombros",
                "Abdômen",
              ].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </datalist>
            <datalist id="equipment">
              {["Barra", "Halteres", "Polia", "Máquina", "Peso corporal"].map(
                (m) => (
                  <option key={m}>{m}</option>
                ),
              )}
            </datalist>
            <label>
              Músculos secundários
              <input
                name="secondaryMuscles"
                defaultValue={modal === "new" ? "" : modal.secondary_muscles}
              />
            </label>
            <label>
              Orientações
              <textarea
                name="instructions"
                rows={4}
                defaultValue={modal === "new" ? "" : modal.instructions}
              />
            </label>
            <label>
              Link demonstrativo (opcional)
              <input
                name="mediaUrl"
                type="url"
                placeholder="https://…"
                defaultValue={modal === "new" ? "" : modal.media_url || ""}
              />
            </label>
            <button className="btn primary full" disabled={busy}>
              {busy ? "Salvando…" : "Salvar exercício"}
            </button>
          </form>
          {modal !== "new" && modal.owner_id && (
            <div className="detail-actions">
              <button
                className="btn secondary"
                disabled={busy}
                onClick={async () => {
                  if (
                    await mutate(
                      "exercises/remove",
                      { id: modal.id, delete: false },
                      "Exercício arquivado. O histórico foi preservado.",
                    )
                  )
                    setModal(null);
                }}
              >
                Arquivar
              </button>
              <button
                className="text-btn danger"
                disabled={busy}
                onClick={async () => {
                  if (
                    confirm(
                      "Excluir permanentemente este exercício? Só é possível excluir movimentos sem uso em fichas.",
                    )
                  )
                    if (
                      await mutate(
                        "exercises/remove",
                        { id: modal.id, delete: true },
                        "Exercício excluído.",
                      )
                    )
                      setModal(null);
                }}
              >
                Excluir definitivamente
              </button>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
export function Plans({
  data,
  mutate,
  busy,
  template,
}: { template: boolean } & PageProps) {
  const router = useRouter();
  const [query, setQuery] = useState(""),
    [archived, setArchived] = useState(false),
    [source, setSource] = useState<Plan | null>(null);
  const [target, setTarget] = useState("");
  const list = data.plans.filter(
    (p) =>
      p.is_template === template &&
      p.archived === archived &&
      p.draft.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
  );
  async function duplicate(p: Plan, asTemplate: boolean) {
    const result = await mutate<Plan>(
      "plans/save",
      {
        id: null,
        relationshipId: asTemplate ? null : target || p.relationship_id,
        isTemplate: asTemplate,
        draft: { ...copyDraft(p.draft), title: `${p.draft.title} (cópia)` },
        revision: 0,
      },
      "Cópia independente criada.",
    );
    if (result) {
      setSource(null);
      router.push(`/${asTemplate ? "modelos" : "fichas"}/${result.data.id}`);
    }
  }
  return (
    <>
      <Head
        title={template ? "Modelos de treino" : "Fichas de treino"}
        text={
          template
            ? "Sua experiência, pronta para uma nova prescrição."
            : "Planeje cada etapa. Publique quando estiver pronto."
        }
        action={
          <Link
            className="btn primary"
            href={`/${template ? "modelos" : "fichas"}/nova`}
          >
            <Plus size={18} />
            {template ? "Criar modelo" : "Criar ficha"}
          </Link>
        }
      />
      <div className="toolbar">
        <label className="search">
          <Search size={18} />
          <input
            aria-label="Buscar ficha"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={template ? "Buscar modelo" : "Buscar ficha"}
          />
        </label>
        <select
          aria-label="Situação da ficha"
          value={String(archived)}
          onChange={(e) => setArchived(e.target.value === "true")}
        >
          <option value="false">Em uso</option>
          <option value="true">Arquivadas</option>
        </select>
      </div>
      {!list.length ? (
        <Empty
          title={
            template
              ? "Seu método merece um modelo"
              : "Toda evolução começa com um plano"
          }
          text={
            template
              ? "Crie um modelo e reutilize a estrutura em novas fichas."
              : "Crie uma ficha do zero ou use um dos seus modelos."
          }
          action={
            <Link
              className="btn primary"
              href={`/${template ? "modelos" : "fichas"}/nova`}
            >
              <Plus size={18} />
              {template ? "Criar primeiro modelo" : "Criar primeira ficha"}
            </Link>
          }
        />
      ) : (
        <div className="plan-grid">
          {list
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
            .map((p) => (
              <article className="plan-card" key={p.id}>
                <div className="plan-card-top">
                  <span className="plan-icon">
                    {template ? (
                      <BookOpen size={23} />
                    ) : (
                      <ClipboardList size={23} />
                    )}
                  </span>
                  <Badge
                    status={
                      p.archived
                        ? "archived"
                        : p.published_version_id
                          ? "published"
                          : "draft"
                    }
                  />
                </div>
                <h2>{p.draft.title}</h2>
                <p className="muted">
                  {template
                    ? p.draft.objective
                    : data.relationships.find((r) => r.id === p.relationship_id)
                        ?.display_name}
                </p>
                <div className="division-pills">
                  {p.draft.divisions.map((d, i) => (
                    <span key={d.id}>
                      {d.name.split(" • ")[0] || String.fromCharCode(65 + i)}
                    </span>
                  ))}
                </div>
                <p className="small-text muted">
                  {p.draft.divisions.length} divisões ·{" "}
                  {p.draft.divisions.reduce(
                    (n, d) => n + d.exercises.length,
                    0,
                  )}{" "}
                  exercícios
                </p>
                <div className="plan-card-actions">
                  <Link
                    className="btn secondary"
                    href={`/${template ? "modelos" : "fichas"}/${p.id}`}
                  >
                    Abrir {template ? "modelo" : "ficha"}
                    <ArrowRight size={16} />
                  </Link>
                  <button
                    className="icon-btn"
                    aria-label={`Duplicar ${p.draft.title}`}
                    onClick={() => {
                      setSource(p);
                      setTarget(p.relationship_id || "");
                    }}
                  >
                    <Copy size={18} />
                  </button>
                </div>
              </article>
            ))}
        </div>
      )}
      {source && (
        <Modal
          title="Criar uma cópia independente"
          onClose={() => setSource(null)}
        >
          <p className="muted">As alterações na cópia não mudam a origem.</p>
          <label>
            Aluno
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Selecione um aluno</option>
              {data.relationships
                .filter((r) => r.status !== "ended")
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.display_name}
                  </option>
                ))}
            </select>
          </label>
          <button
            className="btn primary full"
            disabled={busy || !target}
            onClick={() => duplicate(source, false)}
          >
            Criar ficha para o aluno
          </button>
          <button
            className="btn secondary full"
            disabled={busy}
            onClick={() => duplicate(source, true)}
          >
            Salvar como modelo
          </button>
        </Modal>
      )}
    </>
  );
}
export function ProfilePage({ data, mutate, busy }: PageProps) {
  const [photoError, setPhotoError] = useState("");
  const [photoNotice, setPhotoNotice] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  async function changePhoto(file: File | null) {
    setPhotoError("");
    setPhotoNotice("");
    setPhotoBusy(true);
    try {
      const response = await fetch(
        "/api/photo",
        file
          ? {
              method: "PUT",
              headers: {
                "Content-Type": file.type || "application/octet-stream",
              },
              body: file,
            }
          : { method: "DELETE" },
      );
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || "Não foi possível atualizar a foto.");
      }
      setPhotoNotice(file ? "Foto atualizada." : "Foto removida.");
      window.dispatchEvent(new Event(photoUpdatedEvent));
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : "Falha de conexão.");
    } finally {
      setPhotoBusy(false);
    }
  }
  return (
    <>
      <Head title="Seu perfil" text="Como você aparece no acompanhamento." />
      <form
        className="panel narrow"
        onSubmit={async (e) => {
          e.preventDefault();
          await mutate(
            "profile/save",
            Object.fromEntries(new FormData(e.currentTarget)),
            "Perfil atualizado.",
          );
        }}
      >
        <div className="person">
          <Avatar
            name={data.profile.name}
            photoVersion={
              data.profile.role === "student" ? data.photoVersion : null
            }
          />
          <div>
            <h2>{data.profile.name}</h2>
            <span className="muted">
              {data.profile.role === "teacher" ? "Professor" : "Aluno"}
            </span>
          </div>
        </div>
        <label>
          Nome
          <input
            name="name"
            defaultValue={data.profile.name}
            minLength={2}
            maxLength={100}
            required
          />
        </label>
        <button className="btn primary" disabled={busy}>
          Salvar perfil
        </button>
      </form>
      {data.profile.role === "student" && (
        <section className="panel narrow">
          <h2>Foto de perfil</h2>
          <label>
            Escolher foto
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={photoBusy}
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                if (file) void changePhoto(file);
              }}
            />
          </label>
          <small>JPEG, PNG ou WebP, até 2 MB.</small>
          {data.photoVersion && (
            <button
              className="btn secondary"
              type="button"
              disabled={photoBusy}
              onClick={() => void changePhoto(null)}
            >
              Remover foto
            </button>
          )}
          {photoBusy && <p role="status">Salvando foto…</p>}
          {photoNotice && <p role="status">{photoNotice}</p>}
          {photoError && <p role="alert">{photoError}</p>}
        </section>
      )}
    </>
  );
}
export function HistoryPage({ data }: PageProps) {
  const params = useSearchParams();
  const [day, setDay] = useState(""),
    [rel, setRel] = useState(params.get("aluno") || ""),
    [exercise, setExercise] = useState("");
  const [selected, setSelected] = useState(params.get("sessao") || "");
  const sessions = data.sessions
    .filter(
      (s) =>
        s.status === "completed" &&
        (!rel || s.relationship_id === rel) &&
        (!day || s.started_at.slice(0, 10) === day),
    )
    .sort((a, b) => b.started_at.localeCompare(a.started_at));
  const details = data.sessions.find((s) => s.id === selected);
  const allExercises = new Map(
    data.versions.flatMap((v) =>
      v.snapshot.divisions.flatMap((d) =>
        d.exercises.map((e) => [e.exerciseId, e.name] as const),
      ),
    ),
  );
  const evolution = exercise
    ? data.logs
        .filter(
          (l) =>
            l.status === "done" &&
            sessions.some((s) => s.id === l.session_id) &&
            data.versions.some(
              (v) =>
                v.id ===
                  data.sessions.find((s) => s.id === l.session_id)
                    ?.version_id &&
                v.snapshot.divisions.some((d) =>
                  d.exercises.some(
                    (e) =>
                      e.id === l.prescription_id && e.exerciseId === exercise,
                  ),
                ),
            ),
        )
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    : [];
  return (
    <>
      <Head
        title="Histórico de treinos"
        text="A evolução está no que foi realizado."
      />
      <div className="toolbar wrap">
        <label>
          Data
          <input
            type="date"
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </label>
        {data.profile.role === "teacher" && (
          <label>
            Aluno
            <select value={rel} onChange={(e) => setRel(e.target.value)}>
              <option value="">Todos os alunos</option>
              {data.relationships.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.display_name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Evolução por exercício
          <select
            value={exercise}
            onChange={(e) => setExercise(e.target.value)}
          >
            <option value="">Selecione um exercício</option>
            {[...allExercises].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {exercise && (
        <section className="panel">
          <h2>{allExercises.get(exercise)}</h2>
          <p className="muted">
            Cargas, repetições e duração efetivamente registradas em cada série.
          </p>
          {evolution.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Série</th>
                    <th>Repetições</th>
                    <th>Carga</th>
                    <th>Duração</th>
                  </tr>
                </thead>
                <tbody>
                  {evolution.map((l) => (
                    <tr key={l.id}>
                      <td>
                        {date(
                          data.sessions.find((s) => s.id === l.session_id)!
                            .started_at,
                        )}
                      </td>
                      <td>{l.set_number}</td>
                      <td>{l.reps ?? "—"}</td>
                      <td>{l.load === null ? "—" : `${l.load} kg`}</td>
                      <td>{l.seconds === null ? "—" : `${l.seconds}s`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>
              Ainda não há séries realizadas para este exercício nos filtros
              escolhidos.
            </p>
          )}
        </section>
      )}
      {!sessions.length ? (
        <Empty
          title="Seu histórico está começando"
          text="Os treinos finalizados e suas séries vão aparecer aqui."
        />
      ) : (
        <div className="history-list">
          {sessions.map((s) => {
            const summary = sessionSummary(s, data.logs);
            const d = sessionDivision(s, data.versions);
            return (
              <button
                key={s.id}
                className="history-card"
                onClick={() => setSelected(s.id)}
              >
                <span className="history-date">
                  {new Date(s.started_at).toLocaleDateString("pt-BR", {
                    day: "2-digit",
                  })}
                  <small>
                    {new Date(s.started_at).toLocaleDateString("pt-BR", {
                      month: "short",
                    })}
                  </small>
                </span>
                <div className="grow">
                  <h2>{d?.name || "Treino concluído"}</h2>
                  <p>
                    {data.profile.role === "teacher"
                      ? `${data.relationships.find((r) => r.id === s.relationship_id)?.display_name} · `
                      : ""}
                    {summary.exercises} exercícios · {summary.sets} séries ·{" "}
                    {summary.minutes} min
                  </p>
                </div>
                <ArrowUpRight size={20} />
              </button>
            );
          })}
        </div>
      )}
      {details && (
        <Modal
          title={
            sessionDivision(details, data.versions)?.name || "Resumo do treino"
          }
          onClose={() => setSelected("")}
        >
          <p className="muted">
            {date(details.started_at)} · Versão{" "}
            {data.versions.find((v) => v.id === details.version_id)?.number} ·{" "}
            {sessionSummary(details, data.logs).minutes} min
          </p>
          {sessionDivision(details, data.versions)?.exercises.map((e) => (
            <section className="history-exercise" key={e.id}>
              <h3>{e.name}</h3>
              <p className="muted">
                Prescrição original: {e.sets} séries ·{" "}
                {e.mode === "time"
                  ? `${e.seconds}s`
                  : `${e.repsMin}–${e.repsMax} rep`}{" "}
                · carga sugerida {e.load === null ? "livre" : `${e.load} kg`}
              </p>
              {Array.from({ length: e.sets }, (_, i) => {
                const l = data.logs.find(
                  (l) =>
                    l.session_id === details.id &&
                    l.prescription_id === e.id &&
                    l.set_number === i + 1,
                );
                return (
                  <p className="logged-set" key={i}>
                    <span>Série {i + 1}</span>
                    <strong>
                      {!l
                        ? "Não registrada"
                        : l.status === "skipped"
                          ? "Pulada"
                          : e.mode === "time"
                            ? `${l.seconds}s`
                            : `${l.reps} rep · ${l.load ?? 0} kg`}
                    </strong>
                  </p>
                );
              })}
            </section>
          ))}
        </Modal>
      )}
    </>
  );
}
