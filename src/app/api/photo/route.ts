import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import {
  configured,
  supabaseAdmin,
  supabaseServer,
} from "@/lib/supabase/server";

const limit = 2 * 1024 * 1024;
async function identity() {
  if (!configured()) return null;
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return null;
  const active = await sb.rpc("actor_unblocked");
  return !active.error && active.data ? user.id : null;
}
function sameOrigin(req: NextRequest) {
  return (
    req.headers.get("origin") === new URL(process.env.APP_URL || req.url).origin
  );
}
export async function GET() {
  const user = await identity();
  if (!user) return new NextResponse(null, { status: 401 });
  const result = await supabaseAdmin().rpc("student_photo_access", {
    p_user: user,
    p_action: "read",
  });
  if (result.error || !result.data)
    return new NextResponse(null, { status: 404 });
  return new NextResponse(Buffer.from(result.data, "base64"), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
export async function PUT(req: NextRequest) {
  if (!sameOrigin(req)) return new NextResponse(null, { status: 403 });
  const user = await identity();
  if (!user) return new NextResponse(null, { status: 401 });
  if (Number(req.headers.get("content-length") || 0) > limit || !req.body)
    return NextResponse.json(
      { error: "A imagem deve ter no máximo 2 MB." },
      { status: 413 },
    );
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return NextResponse.json(
        { error: "A imagem deve ter no máximo 2 MB." },
        { status: 413 },
      );
    }
    chunks.push(value);
  }
  try {
    const source = sharp(Buffer.concat(chunks), {
      limitInputPixels: 16_000_000,
      animated: false,
      failOn: "error",
    });
    const meta = await source.metadata();
    if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format))
      throw new Error("Tipo inválido");
    const image = await source
      .rotate()
      .resize(512, 512, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    const saved = await supabaseAdmin().rpc("student_photo_access", {
      p_user: user,
      p_action: "save",
      p_base64: image.toString("base64"),
    });
    if (saved.error) throw new Error("Imagem indisponível");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      {
        error:
          "Não foi possível salvar. Use uma imagem JPEG, PNG ou WebP válida de até 2 MB.",
      },
      { status: 400 },
    );
  }
}
export async function DELETE(req: NextRequest) {
  if (!sameOrigin(req)) return new NextResponse(null, { status: 403 });
  const user = await identity();
  if (!user) return new NextResponse(null, { status: 401 });
  const result = await supabaseAdmin().rpc("student_photo_access", {
    p_user: user,
    p_action: "delete",
  });
  return result.error
    ? NextResponse.json(
        { error: "Não foi possível remover a foto." },
        { status: 400 },
      )
    : NextResponse.json({ ok: true });
}
