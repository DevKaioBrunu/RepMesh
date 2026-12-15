/** URLs antigas continuam disponíveis apenas se forem HTTPS. */
export function safeDemonstrationUrl(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** Aceita somente identificadores de vídeo nas formas oficiais do YouTube. */
export function youtubeEmbedUrl(
  value: string | null | undefined,
): string | null {
  const safe = safeDemonstrationUrl(value);
  if (!safe) return null;
  const url = new URL(safe);
  if (url.port) return null;
  let id: string | null = null;
  if (url.hostname === "youtu.be") {
    const match = url.pathname.match(/^\/([\w-]{11})\/?$/);
    id = match?.[1] ?? null;
  } else if (
    [
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "www.youtube-nocookie.com",
    ].includes(url.hostname)
  ) {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else
      id =
        url.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})\/?$/)?.[1] ??
        null;
  }
  return id && /^[\w-]{11}$/.test(id)
    ? `https://www.youtube-nocookie.com/embed/${id}`
    : null;
}
