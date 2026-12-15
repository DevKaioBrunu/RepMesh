"use client";
import Image from "next/image";
import { useEffect, useRef, type ReactNode } from "react";
import { X, Dumbbell, ArrowUpRight } from "lucide-react";
import Link from "next/link";
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    d?.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-labelledby="modal-title"
    >
      <div className="modal-head">
        <h2 id="modal-title">{title}</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Fechar">
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Empty({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <Dumbbell size={34} aria-hidden="true" />
      <h2>{title}</h2>
      <p>{text}</p>
      {action}
    </div>
  );
}
export function Head({
  eyebrow,
  title,
  text,
  action,
}: {
  eyebrow?: string;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {text && <p className="muted">{text}</p>}
      </div>
      {action && <div className="head-actions">{action}</div>}
    </header>
  );
}
export function Badge({ status }: { status: string }) {
  const labels: Record<string, string> = {
    active: "Ativo",
    pending: "Aguardando confirmação",
    ended: "Vínculo encerrado",
    accepted: "Aceito",
    revoked: "Revogado",
    in_progress: "Em andamento",
    completed: "Concluído",
    draft: "Rascunho",
    published: "Publicada",
    archived: "Arquivada",
  };
  return <span className={`badge ${status}`}>{labels[status] || status}</span>;
}
export function Avatar({
  name,
  small = false,
  photoVersion,
}: {
  name: string;
  small?: boolean;
  photoVersion?: string | null;
}) {
  return (
    <span className={`avatar ${small ? "small" : ""}`} aria-hidden="true">
      {photoVersion ? (
        <Image
          src={`/api/photo?v=${encodeURIComponent(photoVersion)}`}
          alt=""
          width={64}
          height={64}
          unoptimized
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        name
          .split(" ")
          .filter(Boolean)
          .slice(0, 2)
          .map((n) => n[0])
          .join("")
      )}
    </span>
  );
}
export function TextLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link className="text-link" href={href}>
      {children}
      <ArrowUpRight size={16} aria-hidden="true" />
    </Link>
  );
}
export const date = (value: string) =>
  new Date(value).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "short",
    timeZone: "America/Fortaleza",
  });
