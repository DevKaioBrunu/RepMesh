import { describe, expect, it } from "vitest";
import { safeDemonstrationUrl, youtubeEmbedUrl } from "../src/domains/video";

describe("demonstrações", () => {
  it("reconhece formatos comuns e gera somente o endereço incorporado seguro", () => {
    for (const link of [
      "https://www.youtube.com/watch?v=abcdefghijk&t=20",
      "https://youtu.be/abcdefghijk?si=abc",
      "https://m.youtube.com/shorts/abcdefghijk",
      "https://www.youtube.com/embed/abcdefghijk",
    ])
      expect(youtubeEmbedUrl(link)).toBe(
        "https://www.youtube-nocookie.com/embed/abcdefghijk",
      );
  });
  it("não incorpora domínios falsos, IDs inválidos ou URLs inseguras", () => {
    for (const link of [
      "https://youtube.com.evil.example/watch?v=abcdefghijk",
      "https://youtu.be/curto",
      "https://www.youtube.com/watch?v=abcdefghijkXYZ",
      "https://www.youtube.com/playlist?list=abcdefghijk",
      "javascript:alert(1)",
      "http://youtube.com/watch?v=abcdefghijk",
      "https://usuario:senha@youtube.com/watch?v=abcdefghijk",
    ])
      expect(youtubeEmbedUrl(link)).toBeNull();
    expect(safeDemonstrationUrl("javascript:alert(1)")).toBeNull();
    expect(safeDemonstrationUrl("https://example.com/a")).toBe(
      "https://example.com/a",
    );
    expect(safeDemonstrationUrl(null)).toBeNull();
  });
});
