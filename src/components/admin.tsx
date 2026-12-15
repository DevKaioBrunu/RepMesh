"use client";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Modal } from "./ui";

type Teacher = {
  id: string;
  name: string;
  email: string;
  blocked_at: string | null;
};
type Student = {
  id: string;
  name: string;
  created_at: string;
  teachers: string[];
};
type Totals = {
  active_teachers: number;
  blocked_teachers: number;
  students: number;
};
type Page<T> = { items: T[]; total: number };
type Dialog =
  | { kind: "create" }
  | { kind: "edit"; teacher: Teacher }
  | { kind: "delete"; student: Student }
  | null;
async function request<T>(
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`/api/admin/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error || "Não foi possível concluir a operação.");
  return result.data as T;
}
export function AdminTeachers({ logout }: { logout: () => void }) {
  const [tab, setTab] = useState<"teachers" | "students">("teachers");
  const [teacherSearch, setTeacherSearch] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [teacherPage, setTeacherPage] = useState(1);
  const [studentPage, setStudentPage] = useState(1);
  const [teachers, setTeachers] = useState<Page<Teacher> | null>(null);
  const [students, setStudents] = useState<Page<Student> | null>(null);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [totalsError, setTotalsError] = useState(false);
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [revision, setRevision] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const savingRef = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      const path = tab === "teachers" ? "teachers/search" : "students/search";
      const body =
        tab === "teachers"
          ? { search: teacherSearch, page: teacherPage, status: filter }
          : { search: studentSearch, page: studentPage };
      request<Page<Teacher> | Page<Student>>(path, body, controller.signal)
        .then((data) => {
          if (controller.signal.aborted) return;
          const page = tab === "teachers" ? teacherPage : studentPage;
          const last = Math.max(1, Math.ceil(data.total / 20));
          if (page > last) {
            if (tab === "teachers") setTeacherPage(last);
            else setStudentPage(last);
            return;
          }
          if (tab === "teachers") setTeachers(data as Page<Teacher>);
          else setStudents(data as Page<Student>);
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setError("Não foi possível carregar a lista.");
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 200);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [
    tab,
    teacherSearch,
    studentSearch,
    teacherPage,
    studentPage,
    filter,
    revision,
  ]);
  useEffect(() => {
    const controller = new AbortController();
    request<Totals>("totals", {}, controller.signal)
      .then((data) => {
        setTotals(data);
        setTotalsError(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setTotalsError(true);
      });
    return () => controller.abort();
  }, [revision]);
  function refresh(message: string) {
    setNotice(message);
    setRevision((v) => v + 1);
  }
  function close() {
    if (!savingRef.current) {
      setDialog(null);
      setActionError("");
    }
  }
  async function action(
    path: string,
    body: unknown,
    message: string,
    closeDialog = false,
  ) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setActionError("");
    setNotice("");
    try {
      await request(path, body);
      if (closeDialog) {
        setDialog(null);
        if (path === "students/delete")
          window.requestAnimationFrame(() => tabs.current[1]?.focus());
      }
      refresh(message);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Falha de conexão.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % 2;
    else if (event.key === "ArrowLeft") next = (index + 1) % 2;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = 1;
    else return;
    event.preventDefault();
    setTab(next === 0 ? "teachers" : "students");
    tabs.current[next]?.focus();
  }
  const page = tab === "teachers" ? teacherPage : studentPage;
  const data = tab === "teachers" ? teachers : students;
  const search = tab === "teachers" ? teacherSearch : studentSearch;
  const pageCount = Math.max(1, Math.ceil((data?.total || 0) / 20));
  function movePage(n: number) {
    if (tab === "teachers") setTeacherPage(n);
    else setStudentPage(n);
  }
  function submitTeacher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (dialog?.kind === "create")
      void action("teachers/create", values, "Professor cadastrado.", true);
    else if (dialog?.kind === "edit")
      void action(
        "teachers/rename",
        { id: dialog.teacher.id, name: values.name },
        "Nome atualizado.",
        true,
      );
  }
  return (
    <main className="main-content admin-panel">
      <header className="panel-heading">
        <h1>Administração</h1>
        <button className="btn secondary" onClick={logout}>
          Sair
        </button>
      </header>
      <section aria-label="Resumo" className="admin-totals">
        {[
          ["Professores ativos", totals?.active_teachers],
          ["Professores bloqueados", totals?.blocked_teachers],
          ["Alunos cadastrados", totals?.students],
        ].map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{value ?? "—"}</strong>
          </div>
        ))}
      </section>
      {totalsError && (
        <p role="alert">
          Não foi possível carregar o resumo.{" "}
          <button
            className="btn secondary"
            onClick={() => setRevision((v) => v + 1)}
          >
            Tentar novamente
          </button>
        </p>
      )}
      <div className="admin-tabs" role="tablist" aria-label="Cadastros">
        {(["teachers", "students"] as const).map((item, index) => (
          <button
            key={item}
            ref={(el) => {
              tabs.current[index] = el;
            }}
            role="tab"
            id={`tab-${item}`}
            aria-controls={`panel-${item}`}
            aria-selected={tab === item}
            tabIndex={tab === item ? 0 : -1}
            onClick={() => setTab(item)}
            onKeyDown={(e) => onTabKey(e, index)}
          >
            {item === "teachers" ? "Professores" : "Alunos"}
          </button>
        ))}
      </div>
      <section
        className="panel"
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
      >
        <div className="admin-toolbar">
          <h2>{tab === "teachers" ? "Professores" : "Alunos"}</h2>
          {tab === "teachers" && (
            <button
              className="btn primary"
              onClick={() => {
                setActionError("");
                setDialog({ kind: "create" });
              }}
            >
              Adicionar professor
            </button>
          )}
        </div>
        <div className="admin-filters">
          <label>
            Buscar {tab === "teachers" ? "por nome ou e-mail" : "por nome"}
            <input
              value={search}
              maxLength={100}
              onChange={(e) => {
                if (tab === "teachers") {
                  setTeacherSearch(e.target.value);
                  setTeacherPage(1);
                } else {
                  setStudentSearch(e.target.value);
                  setStudentPage(1);
                }
              }}
            />
          </label>
          {tab === "teachers" && (
            <label>
              Situação
              <select
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setTeacherPage(1);
                }}
              >
                <option value="all">Todos</option>
                <option value="active">Ativos</option>
                <option value="blocked">Bloqueados</option>
              </select>
            </label>
          )}
        </div>
        {notice && <p role="status">{notice}</p>}
        {!dialog && actionError && <p role="alert">{actionError}</p>}
        {loading ? (
          <p role="status">Carregando…</p>
        ) : error ? (
          <p role="alert">
            {error}{" "}
            <button
              className="btn secondary"
              onClick={() => setRevision((v) => v + 1)}
            >
              Tentar novamente
            </button>
          </p>
        ) : !data?.items.length ? (
          <p>
            {search || (tab === "teachers" && filter !== "all")
              ? "Nenhum resultado para esta busca ou filtro."
              : tab === "teachers"
                ? "Nenhum professor cadastrado."
                : "Nenhum aluno cadastrado."}
          </p>
        ) : tab === "teachers" ? (
          <div>
            {teachers?.items.map((t) => (
              <div className="admin-row" key={t.id}>
                <strong>{t.name}</strong>
                <span className="admin-email">{t.email}</span>
                <span>{t.blocked_at ? "Bloqueado" : "Ativo"}</span>
                <div className="admin-actions">
                  <button
                    className="btn secondary"
                    onClick={() => {
                      setActionError("");
                      setDialog({ kind: "edit", teacher: t });
                    }}
                  >
                    Editar nome
                  </button>
                  <button
                    className="btn secondary"
                    disabled={saving}
                    onClick={() => {
                      const blocked = !t.blocked_at;
                      if (
                        window.confirm(
                          blocked
                            ? `Bloquear o acesso de ${t.name}?`
                            : `Desbloquear o acesso de ${t.name}?`,
                        )
                      )
                        void action(
                          "teachers/block",
                          { id: t.id, blocked },
                          blocked
                            ? "Professor bloqueado."
                            : "Professor desbloqueado.",
                        );
                    }}
                  >
                    {t.blocked_at ? "Desbloquear" : "Bloquear"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div>
            {students?.items.map((s) => (
              <div className="admin-row student-list-row" key={s.id}>
                <strong>{s.name}</strong>
                <span>
                  Cadastro: {new Date(s.created_at).toLocaleDateString("pt-BR")}
                </span>
                <span>
                  {s.teachers.length
                    ? `Professores: ${s.teachers.join(", ")}`
                    : "Sem acompanhamento em aberto"}
                </span>
                <button
                  className="btn secondary"
                  onClick={() => {
                    setActionError("");
                    setDialog({ kind: "delete", student: s });
                  }}
                >
                  Excluir aluno
                </button>
              </div>
            ))}
          </div>
        )}
        {!loading && !error && !!data?.items.length && (
          <nav className="admin-pagination" aria-label="Paginação">
            <span>
              Página {page} de {pageCount}
            </span>
            <div>
              <button
                className="btn secondary"
                disabled={page <= 1}
                onClick={() => movePage(page - 1)}
              >
                Anterior
              </button>
              <button
                className="btn secondary"
                disabled={page >= pageCount}
                onClick={() => movePage(page + 1)}
              >
                Próxima
              </button>
            </div>
          </nav>
        )}
      </section>
      {dialog && (
        <Modal
          title={
            dialog.kind === "create"
              ? "Adicionar professor"
              : dialog.kind === "edit"
                ? "Editar professor"
                : "Excluir aluno"
          }
          onClose={close}
        >
          {dialog.kind === "delete" ? (
            <>
              <p>
                <strong>{dialog.student.name}</strong>
              </p>
              <p>
                Cadastro:{" "}
                {new Date(dialog.student.created_at).toLocaleDateString(
                  "pt-BR",
                )}
              </p>
              <p>
                {dialog.student.teachers.length
                  ? `Professores: ${dialog.student.teachers.join(", ")}`
                  : "Sem acompanhamento em aberto"}
              </p>
              <p>
                O acesso será bloqueado e todos os vínculos serão encerrados.
                Fichas e histórico serão preservados.
              </p>
              <p>
                Se esses dados não forem suficientes para identificar a pessoa,
                cancele e confirme o cadastro com o professor.
              </p>
              {actionError && <p role="alert">{actionError}</p>}
              <div className="admin-actions">
                <button
                  data-initial-focus
                  className="btn secondary"
                  disabled={saving}
                  onClick={close}
                >
                  Cancelar
                </button>
                <button
                  className="btn danger"
                  disabled={saving}
                  onClick={() =>
                    void action(
                      "students/delete",
                      { id: dialog.student.id },
                      "Aluno excluído; histórico preservado.",
                      true,
                    )
                  }
                >
                  {saving ? "Excluindo…" : "Excluir aluno"}
                </button>
              </div>
            </>
          ) : (
            <form onSubmit={submitTeacher}>
              <label>
                Nome
                <input
                  name="name"
                  minLength={2}
                  maxLength={100}
                  required
                  defaultValue={
                    dialog.kind === "edit" ? dialog.teacher.name : ""
                  }
                />
              </label>
              {dialog.kind === "create" && (
                <>
                  <label>
                    E-mail
                    <input
                      name="email"
                      type="email"
                      required
                      autoComplete="off"
                    />
                  </label>
                  <label>
                    Senha inicial
                    <input
                      name="password"
                      type="password"
                      minLength={12}
                      maxLength={128}
                      required
                      autoComplete="new-password"
                    />
                  </label>
                </>
              )}
              {actionError && <p role="alert">{actionError}</p>}
              <div className="admin-actions">
                <button
                  type="button"
                  className="btn secondary"
                  disabled={saving}
                  onClick={close}
                >
                  Cancelar
                </button>
                <button className="btn primary" disabled={saving}>
                  {saving
                    ? "Salvando…"
                    : dialog.kind === "create"
                      ? "Cadastrar professor"
                      : "Salvar nome"}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </main>
  );
}
