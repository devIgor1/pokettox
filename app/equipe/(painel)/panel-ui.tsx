"use client";
// Pieces shared by the panel pages (Leilões, Mensagens): requests, uploads, status labels, dialogs.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { upload } from "@vercel/blob/client";
import { ImagePlus, LoaderCircle, X } from "lucide-react";
import { reducePhoto } from "@/lib/reduce-photo";
import { cn } from "@/lib/utils";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type Group = { jid: string; subject: string; size: number };

/** Calls a staff API route and returns its JSON; throws the server's message on error. */
export async function api<T = { ok: true }>(path: string, method: "GET" | "POST" | "DELETE" = "GET", body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method, cache: "no-store",
    ...(method === "GET" ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }),
  });
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (response.status === 401) { window.location.replace("/equipe/entrar"); throw new Error("Sua sessão terminou. Entre novamente."); }
  if (!response.ok) throw new Error(data.error || "Não foi possível concluir agora. Tente novamente.");
  return data;
}
export const errorText = (error: unknown) => error instanceof Error ? error.message : "Tente novamente.";

/** Loads data when the page opens and every `everyMs` (0 = only once), keeping the last good answer on failure. */
export function useLoad<T>(path: string, everyMs = 0) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState("");
  const reload = useCallback(async () => {
    try { setData(await api<T>(path)); setError(""); }
    catch (e) { setError(errorText(e)); }
  }, [path]);
  useEffect(() => {
    const first = setTimeout(reload, 0), timer = everyMs ? setInterval(reload, everyMs) : undefined;
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [reload, everyMs]);
  return { data, error, reload };
}

const FILE_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4" };
const MAX_FILE_MB = 16, MAX_ORIGINAL_MB = 40;
/** Sends one file from the browser straight to storage (photos are reduced first) and returns its address. */
export async function storeFile(original: File, folder: "cartas" | "leiloes" | "mensagens" | "banners", video = false) {
  if (!FILE_EXT[original.type] || (!video && original.type === "video/mp4")) throw new Error(`Use foto JPG, PNG ou WebP${video ? ", ou vídeo MP4" : ""}.`);
  if (original.size > MAX_ORIGINAL_MB * 1024 * 1024) throw new Error(`O arquivo passa de ${MAX_ORIGINAL_MB} MB.`);
  const file = await reducePhoto(original);
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`O arquivo passa de ${MAX_FILE_MB} MB.`);
  try { return (await upload(`${folder}/arquivo.${FILE_EXT[file.type]}`, file, { access: "public", handleUploadUrl: "/api/staff/bot/upload", contentType: file.type })).url; }
  catch (e) {
    throw new Error(e instanceof Error && /configurado/.test(e.message) ? "O armazenamento de fotos ainda não foi configurado (Vercel Blob)." : "Não foi possível enviar o arquivo. Tente de novo.");
  }
}
export const isVideo = (url: string) => /[.]mp4($|[?])/i.test(url);

/** Tile that uploads the chosen files right away and reports each stored address. */
export function UploadButton({ folder, label, multiple, video, disabled, onStored, onError, className }: {
  folder: "cartas" | "leiloes" | "mensagens" | "banners"; label: string; multiple?: boolean; video?: boolean; disabled?: boolean;
  onStored: (url: string) => void; onError: (message: string) => void; className?: string;
}) {
  const [busy, setBusy] = useState(false), input = useRef<HTMLInputElement>(null);
  async function chosen(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true); onError("");
    try { for (const file of files) onStored(await storeFile(file, folder, video)); }
    catch (e) { onError(errorText(e)); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }
  return <label className={cn("group/upload relative flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-dashed border-input bg-muted/40 p-3 text-center text-sm font-medium text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground has-focus-visible:border-ring", (busy || disabled) && "pointer-events-none opacity-60", className)}>
    <span className="panel-dots panel-fade-radial pointer-events-none absolute inset-0" aria-hidden="true"/>
    <input ref={input} type="file" className="sr-only" multiple={multiple} disabled={busy || disabled} accept={`image/jpeg,image/png,image/webp${video ? ",video/mp4" : ""}`} onChange={e => chosen(e.target.files)}/>
    <span className="relative flex size-9 items-center justify-center rounded-lg border bg-card shadow-sm transition-transform duration-200 group-hover/upload:-translate-y-0.5">{busy ? <LoaderCircle className="size-4 animate-spin"/> : <ImagePlus className="size-4"/>}</span>
    <span className="relative">{busy ? "Enviando…" : label}</span>
  </label>;
}
/** Small preview of a stored photo (or a video marker) with a remove button. */
export function Thumb({ url, alt, onRemove, className }: { url: string; alt: string; onRemove?: () => void; className?: string }) {
  return <span className={cn("relative block size-24 shrink-0 overflow-hidden rounded-xl border bg-muted", className)}>
    {isVideo(url) ? <span className="flex size-full items-center justify-center text-xs font-semibold text-muted-foreground">Vídeo</span>
      /* eslint-disable-next-line @next/next/no-img-element -- stored file shown as uploaded; no optimization needed in the panel */
      : <img src={url} alt={alt} className="size-full object-cover" loading="lazy"/>}
    {onRemove && <button type="button" onClick={onRemove} aria-label={`Remover: ${alt}`} className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"><X className="size-3.5"/></button>}
  </span>;
}

const TONES = {
  neutral: "border-border bg-muted text-muted-foreground [--dot:var(--muted-foreground)]",
  info: "border-primary/25 bg-primary/10 text-primary [--dot:var(--primary)]",
  live: "border-amber-500/30 bg-amber-500/12 text-amber-800 dark:text-amber-300 [--dot:#f59e0b]",
  good: "border-emerald-500/30 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 [--dot:#10b981]",
  bad: "border-red-500/30 bg-red-500/12 text-red-800 dark:text-red-300 [--dot:#ef4444]",
  off: "border-border bg-transparent text-muted-foreground [--dot:var(--input)]",
} as const;
export type Tone = keyof typeof TONES;
/** Pill with a colored dot. The "live" tone pulses, for things happening right now. */
export function Badge({ tone = "neutral", pulse = tone === "live", className, children }: { tone?: Tone; pulse?: boolean; className?: string; children: ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", TONES[tone], className)}>
    <span className="relative flex size-1.5" aria-hidden="true">
      {pulse && <span className="panel-ping absolute inset-0 rounded-full bg-(--dot)"/>}
      <span className="relative size-1.5 rounded-full bg-(--dot)"/>
    </span>
    {children}
  </span>;
}
const STATUS: Record<string, [string, keyof typeof TONES]> = {
  // auctions
  draft: ["Rascunho", "neutral"], scheduled: ["Programado", "info"], running: ["Em andamento", "live"], finished: ["Finalizado", "good"], cancelled: ["Cancelado", "off"],
  // cards
  pending: ["Aguardando publicação", "neutral"], open: ["Em disputa", "live"], sold: ["Arrematada", "good"], unsold: ["Não arrematada", "off"], "card:cancelled": ["Cancelada", "off"],
  // messages
  "message:scheduled": ["Programada", "info"], sending: ["Enviando", "live"], sent: ["Enviada", "good"], failed: ["Falha", "bad"], "message:cancelled": ["Cancelada", "off"],
};
/** Status pill. `kind` picks the wording where auctions, cards and messages differ. */
export function StatusBadge({ status, kind }: { status: string; kind?: "card" | "message" }) {
  const [label, tone] = STATUS[`${kind}:${status}`] ?? STATUS[status] ?? [status, "neutral"];
  return <Badge tone={tone}>{label}</Badge>;
}
export const statusLabel = (status: string, kind?: "card" | "message") => (STATUS[`${kind}:${status}`] ?? STATUS[status] ?? [status])[0];
export const statusTone = (status: string, kind?: "card" | "message"): Tone => (STATUS[`${kind}:${status}`] ?? STATUS[status] ?? [status, "neutral"])[1];

/** "+55 (11) 91111-0001" */
export const phoneText = (p: string | null | undefined) => p ? `+${p.slice(0, 2)} (${p.slice(2, 4)}) ${p.slice(4, -4)}-${p.slice(-4)}` : "";
export const personText = (p: { name: string | null; phone: string | null } | null | undefined) => p ? p.name || phoneText(p.phone) || "Número oculto" : "—";

/** Asks before a destructive or irreversible action. */
export function Confirm({ open, onOpenChange, title, description, action, destructive, onConfirm }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description: ReactNode; action: string; destructive?: boolean; onConfirm: () => void;
}) {
  return <AlertDialog open={open} onOpenChange={onOpenChange}>
    <AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{description}</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>Voltar</AlertDialogCancel><AlertDialogAction variant={destructive ? "destructive" : "default"} onClick={onConfirm}>{action}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}

/** Select with [value, label] options. */
export function Pick({ value, onChange, options, placeholder, id, className, disabled }: {
  value: string; onChange: (value: string) => void; options: readonly (readonly [string, string])[]; placeholder?: string; id?: string; className?: string; disabled?: boolean;
}) {
  return <Select value={value || undefined} onValueChange={onChange} disabled={disabled}>
    <SelectTrigger id={id} className={cn("w-full", className)}><SelectValue placeholder={placeholder}/></SelectTrigger>
    <SelectContent>{options.map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}</SelectContent>
  </Select>;
}
/** Label above a control, with an optional hint or error below. */
export function Field({ label, htmlFor, hint, error, className, children }: { label: string; htmlFor?: string; hint?: string; error?: string | null; className?: string; children: ReactNode }) {
  return <div className={cn("grid content-start gap-1.5", className)}>
    <label htmlFor={htmlFor} className="text-sm font-semibold">{label}</label>
    {children}
    {error ? <p className="text-xs text-destructive" role="alert">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
  </div>;
}
/** Placeholder while a page loads: shimmering blocks in the rough shape of the content. */
export function Loading({ what = "Carregando…" }: { what?: string }) {
  return <div role="status" className="grid gap-4 py-2">
    <span className="sr-only">{what}</span>
    <div className="grid gap-3 sm:grid-cols-3" aria-hidden="true">{[0, 1, 2].map(i => <div key={i} className="panel-skeleton h-24 rounded-2xl"/>)}</div>
    <div className="panel-skeleton h-64 rounded-2xl" aria-hidden="true"/>
  </div>;
}
export function ErrorBox({ children }: { children: ReactNode }) {
  return children ? <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-900 dark:text-red-200" role="alert">{children}</p> : null;
}
export const groupOptions = (groups: Group[]) => groups.map(g => [g.jid, `${g.subject} (${g.size} pessoas)`] as const);
