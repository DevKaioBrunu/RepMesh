"use client";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { safeDemonstrationUrl, youtubeEmbedUrl } from "@/domains/video";

export function MovementGuide({
  name,
  instructions,
  mediaUrl,
}: {
  name: string;
  instructions?: string;
  mediaUrl?: string | null;
}) {
  const [showVideo, setShowVideo] = useState(false);
  const link = safeDemonstrationUrl(mediaUrl);
  const embed = youtubeEmbedUrl(mediaUrl);
  if (!instructions && !link) return null;
  return (
    <details
      className="movement-guide"
      onToggle={(event) => {
        if (!event.currentTarget.open) setShowVideo(false);
      }}
    >
      <summary>
        Como executar <ChevronRight size={17} />
      </summary>
      {instructions && <p>{instructions}</p>}
      {embed && !showVideo && (
        <button
          type="button"
          className="btn secondary demonstration-button"
          onClick={() => setShowVideo(true)}
        >
          Ver demonstração
        </button>
      )}
      {embed && showVideo && (
        <div className="demonstration-video">
          <iframe
            title={`Demonstração: ${name}`}
            src={embed}
            allow="encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      )}
      {link && (
        <a
          className="text-link demonstration-link"
          href={link}
          target="_blank"
          rel="noopener noreferrer"
        >
          {embed ? "Abrir vídeo no YouTube" : "Ver demonstração"}
        </a>
      )}
    </details>
  );
}
