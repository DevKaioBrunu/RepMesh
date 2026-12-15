import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  configured,
  supabaseServer,
  supabaseAdmin,
} from "@/lib/supabase/server";
import {
  directStudentSchema,
  exerciseSchema,
  savePlanSchema,
  setSchema,
  idSchema,
  validCPF,
} from "@/domains/validation";
export const dynamic = "force-dynamic";
export async function GET() {
  if (!configured())
    return NextResponse.json(
      { error: "Configure o Supabase conforme o README." },
      { status: 503 },
    );
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user)
    return NextResponse.json(
      { error: "Entre para continuar." },
      { status: 401 },
    );
  const active = await sb.rpc("actor_unblocked");
  if (active.error || !active.data)
    return NextResponse.json(
      { error: "Acesso indisponível. Entre em contato com o administrador." },
      { status: 403 },
    );
  const { data: profile, error: pe } = await sb
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();
  if (pe || !profile)
    return NextResponse.json(
      { error: "Não foi possível carregar o perfil." },
      { status: 500 },
    );
  const tables = [
    "relationships",
    "exercises",
    "plans",
    "plan_versions",
    "sessions",
    "set_logs",
    "profiles",
  ] as const;
  const results = await Promise.all(tables.map((t) => sb.from(t).select("*")));
  if (results.some((r) => r.error))
    return NextResponse.json(
      { error: "Não foi possível carregar seus dados. Tente novamente." },
      { status: 500 },
    );
  const [relationships, exercises, plans, versions, sessions, logs, teachers] =
    results.map((r) => r.data || []);
  const { data: studentPlans, error } =
    profile.role === "student"
      ? await sb.rpc("student_plans")
      : { data: [], error: null };
  if (error)
    return NextResponse.json(
      { error: "Não foi possível carregar suas fichas." },
      { status: 500 },
    );
  const photo =
    profile.role === "student"
      ? await sb.rpc("student_photo_metadata")
      : { data: null, error: null };
  if (photo.error)
    return NextResponse.json(
      { error: "Não foi possível carregar o perfil." },
      { status: 500 },
    );
  return NextResponse.json(
    {
      profile,
      photoVersion: photo.data,
      relationships,
      exercises,
      plans,
      versions,
      sessions,
      logs,
      teachers,
      studentPlans,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const canonicalOrigin = new URL(process.env.APP_URL || req.url).origin;
  if (req.headers.get("origin") !== canonicalOrigin)
    return NextResponse.json(
      { error: "Origem não autorizada." },
      { status: 403 },
    );
  if (!configured())
    return NextResponse.json(
      { error: "Configure o Supabase conforme o README." },
      { status: 503 },
    );
  const action = (await context.params).path.join("/");
  try {
    const body = await req.json();
    const sb = await supabaseServer();
    if (action === "auth/student") {
      const b = z.object({ cpf: z.string().max(32) }).parse(body);
      const admin = supabaseAdmin();
      const limit = await admin.rpc("consume_student_login_attempt");
      if (limit.error) throw new Error("Limite indisponível");
      if (!limit.data)
        return NextResponse.json(
          { error: "Muitas tentativas. Aguarde um minuto." },
          { status: 429 },
        );
      const invalid = () =>
        NextResponse.json(
          {
            error:
              "Não foi possível entrar. Confira o CPF e procure seu professor.",
          },
          { status: 400 },
        );
      if (!validCPF(b.cpf)) return invalid();
      const result = await admin.rpc("resolve_student_login", { p_cpf: b.cpf });
      if (result.error) throw new Error("Consulta indisponível");
      if (!result.data) return invalid();
      const link = await admin.auth.admin.generateLink({
        type: "magiclink",
        email: result.data,
      });
      if (link.error || !link.data.properties?.hashed_token) return invalid();
      const session = await sb.auth.verifyOtp({
        token_hash: link.data.properties.hashed_token,
        type: "magiclink",
      });
      if (session.error) return invalid();
      return NextResponse.json({ ok: true });
    }
    if (action === "auth/login") {
      const b = z
        .object({ email: z.email(), password: z.string().min(1) })
        .parse(body);
      const login = await sb.auth.signInWithPassword(b);
      if (login.error || !login.data.user)
        return NextResponse.json(
          { error: "Confira e-mail e senha." },
          { status: 400 },
        );
      const profile = await sb
        .from("profiles")
        .select("role,blocked_at")
        .eq("id", login.data.user.id)
        .maybeSingle();
      if (
        profile.error ||
        !profile.data ||
        !["teacher", "admin"].includes(profile.data.role) ||
        profile.data.blocked_at
      ) {
        await sb.auth.signOut();
        return NextResponse.json(
          { error: "Acesso indisponível. Confira seus dados." },
          { status: 403 },
        );
      }
      return NextResponse.json({ ok: true });
    }
    if (action === "auth/recover") {
      const b = z.object({ email: z.email() }).parse(body);
      await sb.auth.resetPasswordForEmail(b.email, {
        redirectTo: `${process.env.APP_URL || req.nextUrl.origin}/auth/callback?next=/senha`,
      });
      return NextResponse.json({
        ok: true,
        message: "Se houver uma conta, você receberá as instruções por e-mail.",
      });
    }
    const {
      data: { user },
    } = await sb.auth.getUser();
    if (!user)
      return NextResponse.json(
        { error: "Sua sessão expirou. Entre novamente." },
        { status: 401 },
      );
    if (action === "auth/logout") {
      await sb.auth.signOut();
      return NextResponse.json({ ok: true });
    }
    const active = await sb.rpc("actor_unblocked");
    if (active.error || !active.data)
      return NextResponse.json(
        { error: "Acesso indisponível. Entre em contato com o administrador." },
        { status: 403 },
      );
    if (action === "auth/password") {
      const b = z.object({ password: z.string().min(12) }).parse(body);
      const { error } = await sb.auth.updateUser(b);
      if (error) throw new Error("Não foi possível atualizar sua senha.");
      return NextResponse.json({ ok: true });
    }
    if (action === "students/direct" || action === "students/confirm") {
      const admin = supabaseAdmin();
      let relationshipId: string | null = null;
      let b;
      if (action === "students/confirm") {
        relationshipId = idSchema.parse(body).id;
        const details = await admin.rpc("transition_student_details", {
          p_teacher: user.id,
          p_relationship: relationshipId,
        });
        if (details.error || !details.data)
          return NextResponse.json(
            { error: "Acompanhamento indisponível." },
            { status: 403 },
          );
        b = directStudentSchema.parse(details.data);
      } else b = directStudentSchema.parse(body);
      const reserve = () =>
        admin.rpc("reserve_direct_student", {
          p_teacher: user.id,
          p_cpf: b.cpf,
        });
      let reserved = await reserve();
      if (
        reserved.error?.code === "P0001" &&
        reserved.error.message === "Acesso negado"
      )
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
      if (reserved.error || !reserved.data)
        throw new Error("Reserva indisponível");
      let account = reserved.data.account_id || reserved.data.candidate_id;
      if (!account) {
        const studentId = reserved.data.student_id;
        const created = await admin.auth.admin.createUser({
          email: `${studentId}@student.repmesh.invalid`,
          email_confirm: true,
          user_metadata: { name: b.name },
          app_metadata: { repmesh_student_id: studentId },
        });
        if (created.data.user) account = created.data.user.id;
        else {
          // Outra requisição pode ter criado a mesma conta; a marca do servidor
          // é conferida no banco antes de recuperar uma conta incompleta.
          reserved = await reserve();
          if (reserved.error || !reserved.data?.candidate_id)
            throw new Error("Conta indisponível");
          account = reserved.data.candidate_id;
        }
      }
      const args = {
        p_teacher: user.id,
        p_student: reserved.data.student_id,
        p_account: account,
        p_name: b.name,
        p_objective: b.objective,
        p_level: b.level,
      };
      const result = relationshipId
        ? await admin.rpc("finish_pending_student", {
            ...args,
            p_relationship: relationshipId,
          })
        : await admin.rpc("finish_direct_student", args);
      if (result.error) throw new Error("Vínculo indisponível");
      return NextResponse.json({ data: result.data });
    }
    if (
      [
        "admin/teachers/search",
        "admin/students/search",
        "admin/totals",
      ].includes(action)
    ) {
      const adminCheck = await sb.rpc("is_admin");
      if (adminCheck.error || !adminCheck.data)
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
      const common = {
        search: z.string().trim().max(100).default(""),
        page: z.number().int().min(1).max(100000).default(1),
      };
      const result =
        action === "admin/teachers/search"
          ? await (async () => {
              const b = z
                .object({
                  ...common,
                  status: z.enum(["all", "active", "blocked"]).default("all"),
                })
                .strict()
                .parse(body);
              return sb.rpc("admin_search_teachers", {
                p_search: b.search,
                p_status: b.status,
                p_page: b.page,
              });
            })()
          : action === "admin/students/search"
            ? await (async () => {
                const b = z.object(common).strict().parse(body);
                return sb.rpc("admin_search_students", {
                  p_search: b.search,
                  p_page: b.page,
                });
              })()
            : await (async () => {
                z.object({}).strict().parse(body);
                return sb.rpc("admin_panel_totals");
              })();
      if (result.error) throw new Error("Consulta indisponível");
      return NextResponse.json(
        { data: result.data },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
    if (
      action === "admin/teachers/list" ||
      action === "admin/teachers/rename" ||
      action === "admin/teachers/create" ||
      action === "admin/teachers/block"
    ) {
      const adminCheck = await sb.rpc("is_admin");
      if (adminCheck.error || !adminCheck.data)
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
      if (action === "admin/teachers/block") {
        const b = z.object({ id: z.uuid(), blocked: z.boolean() }).parse(body);
        const result = await sb.rpc("admin_set_teacher_block", {
          p_teacher: b.id,
          p_blocked: b.blocked,
        });
        if (result.error)
          return NextResponse.json(
            { error: "Não foi possível alterar o acesso do professor." },
            { status: 400 },
          );
        return NextResponse.json({ ok: true });
      }
      if (action === "admin/teachers/create") {
        const b = z
          .object({
            name: z.string().trim().min(2).max(100),
            email: z.email(),
            password: z.string().min(12).max(128),
          })
          .parse(body);
        const service = supabaseAdmin();
        const nonce = randomUUID();
        const created = await service.auth.admin.createUser({
          email: b.email,
          password: b.password,
          email_confirm: true,
          user_metadata: { name: b.name },
          app_metadata: { teacher_provision_nonce: nonce },
        });
        if (created.error || !created.data.user)
          return NextResponse.json(
            { error: "Não foi possível criar o professor. Confira os dados." },
            { status: 400 },
          );
        const result = await service.rpc("admin_finish_teacher", {
          p_admin: user.id,
          p_teacher: created.data.user.id,
          p_nonce: nonce,
        });
        if (result.error)
          return NextResponse.json(
            {
              error:
                "A conta foi criada, mas a ativação não foi confirmada. Solicite revisão ao operador.",
            },
            { status: 500 },
          );
        return NextResponse.json({ ok: true });
      }
      if (action === "admin/teachers/list") {
        const result = await sb.rpc("admin_list_teachers");
        if (result.error) throw new Error("Consulta indisponível");
        return NextResponse.json({ data: result.data });
      }
      const b = z
        .object({ id: z.uuid(), name: z.string().trim().min(2).max(100) })
        .parse(body);
      const result = await sb.rpc("admin_rename_teacher", {
        p_teacher: b.id,
        p_name: b.name,
      });
      if (result.error)
        return NextResponse.json(
          { error: "Não foi possível atualizar o professor." },
          { status: 400 },
        );
      return NextResponse.json({ ok: true });
    }
    if (
      action === "admin/students/list" ||
      action === "admin/students/delete"
    ) {
      const adminCheck = await sb.rpc("is_admin");
      if (adminCheck.error || !adminCheck.data)
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
      if (action === "admin/students/list") {
        const result = await sb.rpc("admin_list_students");
        if (result.error) throw new Error("Consulta indisponível");
        return NextResponse.json({ data: result.data });
      }
      const b = z.object({ id: z.uuid() }).parse(body);
      const result = await sb.rpc("admin_deactivate_student", {
        p_student: b.id,
      });
      if (result.error)
        return NextResponse.json(
          { error: "Não foi possível excluir o aluno." },
          { status: 400 },
        );
      return NextResponse.json({ ok: true });
    }
    let rpc = "";
    let args: Record<string, unknown> = {};
    switch (action) {
      case "students/find": {
        const b = z
          .object({ cpf: z.string().refine(validCPF, "CPF inválido") })
          .parse(body);
        rpc = "find_student_by_cpf";
        args = { p_cpf: b.cpf };
        break;
      }
      case "students/update": {
        const b = z
          .object({
            id: z.uuid(),
            name: z.string().trim().min(2).max(100),
            objective: z.string().max(500),
            level: z.string().max(50),
            end: z.boolean().default(false),
          })
          .parse(body);
        rpc = "update_relationship";
        args = {
          p_id: b.id,
          p_name: b.name,
          p_objective: b.objective,
          p_level: b.level,
          p_end: b.end,
        };
        break;
      }
      case "exercises/save": {
        const b = exerciseSchema.parse(body);
        rpc = "save_exercise";
        args = { p_id: b.id || null, p_data: b };
        break;
      }
      case "exercises/remove": {
        const b = z.object({ id: z.uuid(), delete: z.boolean() }).parse(body);
        rpc = "remove_exercise";
        args = { p_id: b.id, p_delete: b.delete };
        break;
      }
      case "plans/save": {
        const b = savePlanSchema.parse(body);
        rpc = "save_plan";
        args = {
          p_id: b.id,
          p_relationship: b.relationshipId,
          p_template: b.isTemplate,
          p_draft: b.draft,
          p_revision: b.revision,
        };
        break;
      }
      case "plans/publish": {
        const b = z
          .object({ id: z.uuid(), revision: z.number().int().positive() })
          .parse(body);
        rpc = "publish_plan";
        args = { p_id: b.id, p_revision: b.revision };
        break;
      }
      case "plans/archive":
        rpc = "archive_plan";
        args = { p_id: idSchema.parse(body).id };
        break;
      case "sessions/start": {
        const b = z
          .object({ planId: z.uuid(), divisionId: z.uuid() })
          .parse(body);
        rpc = "start_session";
        args = { p_plan: b.planId, p_division: b.divisionId };
        break;
      }
      case "sessions/set": {
        const b = setSchema.parse(body);
        rpc = "record_set";
        args = {
          p_session: b.sessionId,
          p_prescription: b.prescriptionId,
          p_number: b.number,
          p_status: b.status,
          p_reps: b.reps,
          p_load: b.load,
          p_seconds: b.seconds,
        };
        break;
      }
      case "sessions/finish": {
        const b = z.object({ id: z.uuid(), confirm: z.boolean() }).parse(body);
        rpc = "finish_session";
        args = { p_session: b.id, p_confirm: b.confirm };
        break;
      }
      case "sessions/rest":
        rpc = "end_rest";
        args = { p_session: idSchema.parse(body).id };
        break;
      case "profile/save": {
        const b = z
          .object({ name: z.string().trim().min(2).max(100) })
          .parse(body);
        rpc = "update_profile";
        args = { p_name: b.name };
        break;
      }
      default:
        return NextResponse.json(
          { error: "Ação não encontrada." },
          { status: 404 },
        );
    }
    const { data, error } = await sb.rpc(rpc, args);
    if (error) {
      // Mensagens de negócio são intencionais; detalhes SQL, chaves e dados nunca saem.
      const safe =
        error.code === "P0001"
          ? error.message
          : error.code === "23505"
            ? "O registro já existe. Reabra e tente novamente."
            : "Não foi possível salvar. Confira os dados e tente novamente.";
      return NextResponse.json({ error: safe }, { status: 400 });
    }
    return NextResponse.json({ data });
  } catch (error) {
    if (error instanceof z.ZodError)
      return NextResponse.json(
        {
          error: error.issues
            .map((i) => `${i.path.join(".")}: ${i.message}`)
            .join("; "),
          fields: error.flatten(),
        },
        { status: 400 },
      );
    return NextResponse.json(
      {
        error:
          "Não foi possível concluir. Verifique a conexão e tente novamente.",
      },
      { status: 500 },
    );
  }
}
