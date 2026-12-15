"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  BookOpen,
  Check,
  ClipboardList,
  Dumbbell,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  UserRound,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import type { Bundle } from "@/domains/types";
import { brand, photoUpdatedEvent } from "@/lib/brand";
import { Avatar, Head } from "./ui";
import {
  Dashboard,
  Students,
  Exercises,
  Plans,
  ProfilePage,
  HistoryPage,
} from "./pages";
import { Editor } from "./editor";
import { StudentHome, Workout } from "./workout";
import { AdminTeachers } from "./admin";
export type Mutation = <T = unknown>(
  action: string,
  body: unknown,
  message?: string,
) => Promise<{ data: T; warning?: string } | null>;
export type PageProps = { data: Bundle; mutate: Mutation; busy: boolean };
export function App({ configured }: { configured: boolean }) {
  const [data, setData] = useState<Bundle | null>(null),
    [loading, setLoading] = useState(configured),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [menu, setMenu] = useState(false),
    [online, setOnline] = useState(true);
  const pathname = usePathname(),
    router = useRouter();
  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/data", { cache: "no-store" });
      if (r.status === 401) {
        setData(null);
        return;
      }
      const b = await r.json();
      if (!r.ok) throw new Error(b.error);
      setData(b);
    } catch (e) {
      setError(
        e instanceof Error && !(e instanceof TypeError)
          ? e.message
          : "Não foi possível carregar seus dados.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (!configured) return;
    const task = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(task);
  }, [configured, refresh]);
  useEffect(() => {
    const on = () => setOnline(true),
      off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  useEffect(() => {
    const onPhoto = () => void refresh();
    window.addEventListener(photoUpdatedEvent, onPhoto);
    return () => window.removeEventListener(photoUpdatedEvent, onPhoto);
  }, [refresh]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 6500);
    return () => clearTimeout(t);
  }, [notice]);
  const mutate: Mutation = async <T,>(
    action: string,
    body: unknown,
    message?: string,
  ) => {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error);
      if (result.warning) setError(result.warning);
      else if (message) setNotice(message);
      await refresh();
      return result as { data: T; warning?: string };
    } catch (e) {
      setError(
        e instanceof Error && !(e instanceof TypeError)
          ? e.message
          : "Falha de conexão. Tente novamente.",
      );
      return null;
    } finally {
      setBusy(false);
    }
  };
  const logout = async () => {
    if (await mutate("auth/logout", {})) {
      setData(null);
      router.push("/");
    }
  };
  const feedback = (
    <>
      {!online && (
        <div className="offline" role="status">
          <WifiOff size={18} />
          Sem conexão. Seus registros pendentes ficam neste aparelho.
        </div>
      )}
      {error && (
        <div className="alert error" role="alert">
          {error}
          <button onClick={() => setError("")} aria-label="Fechar aviso">
            <X size={18} />
          </button>
        </div>
      )}
      {notice && (
        <div className="toast" role="status">
          <Check size={18} />
          {notice}
        </div>
      )}
    </>
  );
  if (!configured)
    return (
      <main className="setup">
        <Brand />
        <h1>Seu espaço de treino começa aqui.</h1>
        <p>
          Configure o Supabase local seguindo o README do projeto. Depois,
          reinicie o servidor para abrir o {brand.name}.
        </p>
        <code>npm run db:start</code>
        <code>npm run demo:seed</code>
      </main>
    );
  if (loading)
    return (
      <main className="loading">
        <Brand />
        <p role="status">Preparando seu espaço de treino…</p>
      </main>
    );
  if (!data)
    return (
      <>
        {feedback}
        <Auth
          onSuccess={async () => {
            await refresh();
            router.push("/");
          }}
          onError={setError}
        />
      </>
    );
  if (data.profile.role === "admin")
    return (
      <>
        {feedback}
        {pathname === "/senha" ? (
          <Password data={data} mutate={mutate} busy={busy} />
        ) : (
          <AdminTeachers logout={() => void logout()} />
        )}
      </>
    );
  const teacher = data.profile.role === "teacher";
  const nav = teacher
    ? [
        { href: "/painel", label: "Painel", icon: LayoutDashboard },
        { href: "/alunos", label: "Alunos", icon: Users },
        { href: "/exercicios", label: "Exercícios", icon: Dumbbell },
        { href: "/modelos", label: "Modelos", icon: BookOpen },
        { href: "/fichas", label: "Fichas", icon: ClipboardList },
      ]
    : [
        { href: "/treino", label: "Treino", icon: Dumbbell },
        { href: "/historico", label: "Histórico", icon: History },
        { href: "/perfil", label: "Perfil", icon: UserRound },
      ];
  const section = pathname.split("/")[1];
  const props = { data, mutate, busy };
  let content;
  if (section === "senha") content = <Password {...props} />;
  else if (section === "perfil") content = <ProfilePage {...props} />;
  else if (section === "historico") content = <HistoryPage {...props} />;
  else if (teacher) {
    if (section === "alunos") content = <Students {...props} />;
    else if (section === "exercicios") content = <Exercises {...props} />;
    else if (
      (section === "fichas" || section === "modelos") &&
      pathname.split("/")[2]
    )
      content = (
        <Editor
          key={pathname}
          {...props}
          planId={pathname.split("/")[2]}
          template={section === "modelos"}
        />
      );
    else if (section === "fichas" || section === "modelos")
      content = <Plans {...props} template={section === "modelos"} />;
    else content = <Dashboard {...props} />;
  } else
    content =
      section === "sessao" ? (
        <Workout {...props} sessionId={pathname.split("/")[2]} />
      ) : (
        <StudentHome {...props} />
      );
  return (
    <div className={`app-shell ${teacher ? "teacher" : "student"}`}>
      {feedback}
      <aside className={`sidebar ${menu ? "open" : ""}`}>
        <Brand />
        <div className="workspace-label">
          {teacher ? "Área do professor" : "Seu acompanhamento"}
        </div>
        <nav aria-label="Navegação principal">
          {nav.map((n) => (
            <Link
              href={n.href}
              key={n.href}
              onClick={() => setMenu(false)}
              className={
                pathname.startsWith(n.href) ||
                (pathname === "/" && n === nav[0])
                  ? "selected"
                  : ""
              }
            >
              <n.icon size={20} />
              {n.label}
              {n.label === "Alunos" && (
                <span className="nav-count">
                  {
                    data.relationships.filter((r) => r.status !== "ended")
                      .length
                  }
                </span>
              )}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="support-note">
            <Activity size={20} />
            <p>
              Consistência transforma.
              <br />
              <span>Um treino de cada vez.</span>
            </p>
          </div>
          <Link href="/perfil" className="user-card">
            <Avatar
              name={data.profile.name}
              small
              photoVersion={
                data.profile.role === "student" ? data.photoVersion : null
              }
            />
            <span>
              <strong>{data.profile.name}</strong>
              <small>{teacher ? "Professor" : "Aluno"}</small>
            </span>
          </Link>
          <button className="logout" onClick={logout}>
            <LogOut size={17} />
            Sair da conta
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <button
            className="mobile-menu icon-btn"
            onClick={() => setMenu(!menu)}
            aria-label="Abrir navegação"
          >
            <Menu />
          </button>
          <span className="topbar-title">
            {brand.name}
            <span className="muted">
              {" "}
              / {teacher ? "Área do professor" : "Seu treino"}
            </span>
          </span>
          <div className="topbar-right">
            <span className="connection">
              <i />
              {online ? "Conectado" : "Sem conexão"}
            </span>
            <Link href="/perfil" aria-label="Abrir perfil">
              <Avatar
                name={data.profile.name}
                small
                photoVersion={
                  data.profile.role === "student" ? data.photoVersion : null
                }
              />
            </Link>
          </div>
        </header>
        <main id="conteudo" className="main-content">
          {content}
        </main>
        <footer className="workspace-footer">
          {brand.name}
          <span>Mais clareza em cada repetição.</span>
        </footer>
      </div>
      {!teacher && (
        <nav className="bottom-nav" aria-label="Navegação no celular">
          {nav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={pathname.startsWith(n.href) ? "selected" : ""}
            >
              <n.icon size={22} />
              {n.label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
function Brand() {
  return (
    <Link href="/" className="brand">
      <span className="brand-mark">
        <Dumbbell size={27} strokeWidth={2.5} />
      </span>
      <span>{brand.name}</span>
    </Link>
  );
}
function Auth({
  onSuccess,
  onError,
}: {
  onSuccess: () => Promise<void>;
  onError: (s: string) => void;
}) {
  const [mode, setMode] = useState<"login" | "student" | "recover">("login"),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    onError("");
    const form = e.currentTarget;
    const f = new FormData(form);
    try {
      const r = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(f)),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error);
      if (mode === "login" || mode === "student") await onSuccess();
      else setMessage(b.message);
    } catch (e) {
      const passwordField =
        form.querySelector<HTMLInputElement>('[name="password"]');
      if (passwordField) passwordField.value = "";
      onError(
        e instanceof Error && !(e instanceof TypeError)
          ? e.message
          : "Falha de conexão. Tente novamente.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-layout">
      <section className="auth-story" data-initial={brand.name[0]}>
        <Brand />
        <div className="auth-copy">
          <span className="training-line" />
          <h1>
            O próximo nível
            <br />
            começa no
            <br />
            seu treino.
          </h1>
          <p>
            Da primeira prescrição à última série.
            <br />
            Professor e aluno, na mesma direção.
          </p>
        </div>
        <div className="auth-bottom">
          <Dumbbell size={20} />
          <span>Planeje. Execute. Evolua.</span>
        </div>
      </section>
      <section className="auth-panel">
        <div className="auth-form">
          <p className="eyebrow">Bem-vindo ao {brand.name}</p>
          <h2>
            {mode === "student"
              ? "Acesso do aluno"
              : mode === "login"
                ? "Vamos treinar?"
                : "Recupere seu acesso"}
          </h2>
          <p className="muted">
            {mode === "student"
              ? "Informe o CPF cadastrado pelo seu professor."
              : mode === "login"
                ? "Professores entram com e-mail e senha."
                : "Enviaremos um link para redefinir sua senha."}
          </p>
          <form onSubmit={submit}>
            {mode === "student" ? (
              <label>
                CPF
                <input
                  name="cpf"
                  inputMode="numeric"
                  autoComplete="off"
                  required
                  maxLength={14}
                  placeholder="000.000.000-00"
                />
              </label>
            ) : (
              <label>
                E-mail
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="voce@exemplo.com"
                />
              </label>
            )}
            {mode !== "recover" && mode !== "student" && (
              <label>
                Senha
                <input
                  name="password"
                  type="password"
                  required
                  minLength={1}
                  autoComplete="current-password"
                  placeholder="Sua senha"
                />
              </label>
            )}
            <button className="btn primary full" disabled={busy}>
              {busy
                ? "Aguarde…"
                : mode === "login" || mode === "student"
                  ? "Entrar"
                  : "Enviar instruções"}
              <ArrowRight size={18} />
            </button>
          </form>
          {message && (
            <p role="status" className="inline-success">
              {message}
            </p>
          )}
          <div className="auth-options">
            <button
              className="text-btn"
              type="button"
              onClick={() => {
                setMode(mode === "student" ? "login" : "student");
                setMessage("");
              }}
            >
              {mode === "student" ? "Sou professor" : "Sou aluno"}
            </button>
            <button
              className="text-btn"
              onClick={() => {
                setMode(mode === "recover" ? "login" : "recover");
                setMessage("");
              }}
            >
              {mode === "recover" ? "Voltar para entrar" : "Esqueci a senha"}
            </button>
          </div>
          <p className="auth-footnote">
            Acesso de professores é provisionado pelo administrador.
          </p>
        </div>
      </section>
    </main>
  );
}
function Password({ mutate, busy }: PageProps) {
  return (
    <>
      <Head title="Nova senha" />
      <form
        className="panel narrow"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          await mutate(
            "auth/password",
            { password: f.get("password") },
            "Senha atualizada.",
          );
        }}
      >
        <label>
          Nova senha
          <input
            type="password"
            name="password"
            autoComplete="new-password"
            minLength={12}
            required
          />
        </label>
        <button className="btn primary" disabled={busy}>
          Salvar senha
        </button>
      </form>
    </>
  );
}
