import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { configured, supabaseServer } from "@/lib/supabase/server";

const parameters = z.object({
  query: z.string().max(120),
  muscle: z.string().max(100),
  equipment: z.string().max(100),
  scope: z.enum(["", "global", "own"]),
  modality: z.string().max(100),
  page: z.coerce.number().int().min(1).max(100000),
});

export async function GET(request: NextRequest) {
  if (!configured())
    return NextResponse.json(
      { error: "Serviço indisponível." },
      { status: 503 },
    );
  const p = request.nextUrl.searchParams;
  const parsed = parameters.safeParse({
    query: p.get("query") ?? "",
    muscle: p.get("muscle") ?? "",
    equipment: p.get("equipment") ?? "",
    scope: p.get("scope") ?? "",
    modality: p.get("modality") ?? "",
    page: p.get("page") ?? "1",
  });
  if (!parsed.success)
    return NextResponse.json({ error: "Filtros inválidos." }, { status: 400 });
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user)
    return NextResponse.json(
      { error: "Entre para continuar." },
      { status: 401 },
    );
  const [active, profile] = await Promise.all([
    sb.rpc("actor_unblocked"),
    sb.from("profiles").select("role").eq("id", user.id).single(),
  ]);
  if (
    active.error ||
    !active.data ||
    profile.error ||
    profile.data?.role !== "teacher"
  )
    return NextResponse.json(
      { error: "Acesso indisponível." },
      { status: 403 },
    );
  const { query, muscle, equipment, scope, modality, page } = parsed.data;
  const result = await sb.rpc("search_exercise_catalog", {
    p_query: query,
    p_muscle: muscle,
    p_equipment: equipment,
    p_scope: scope,
    p_modality: modality,
    p_page: page,
  });
  if (result.error)
    return NextResponse.json(
      { error: "Não foi possível carregar os exercícios." },
      { status: 500 },
    );
  return NextResponse.json(result.data, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
