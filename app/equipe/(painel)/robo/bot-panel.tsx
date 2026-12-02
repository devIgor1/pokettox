"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Bot, CircleAlert, CircleCheck, Send, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EmptyState, Notice, Page, PageHeader, Surface, Timeline, TimelineItem } from "../panel-kit";
import { Confirm, ErrorBox, Loading } from "../panel-ui";

type Status = { state: string; qr: string | null; phone: string | null; last_error: string | null; updated_at: number; online: boolean | null };
type Command = { id: string; kind: string; status: string; attempts: number; error: string | null; created_at: number; sent_at: number | null; subject: string | null; payload: { text?: string; pollId?: string; caption?: string; video?: boolean } };
type Data = { status: Status | null; outbox: Command[] };

const time = (ms: number) => new Date(ms).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const phone = (p: string | null) => p ? `+${p.slice(0, 2)} (${p.slice(2, 4)}) ${p.slice(4, -4)}-${p.slice(-4)}` : "";
const stateLabel: Record<string, string> = { starting: "Iniciando", qr: "Aguardando leitura do QR code", connecting: "Conectando", open: "Conectado", closed: "Desconectado (tentando de novo)", logged_out: "Número desconectado", paused: "QR code expirado" };
const commandLabel: Record<string, string> = { pending: "Na fila", sending: "Enviando", sent: "Enviado", failed: "Falhou", cancelled: "Cancelado" };

async function post(action: string, body: unknown) {
  const response = await fetch(`/api/staff/bot/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(result.error || "Não foi possível enviar o comando.");
}

const ORBS = {
  good: "border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  warn: "border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-300",
  neutral: "border-border bg-muted text-muted-foreground",
} as const;
/** Round status light with the state icon; pulses while the bot is online. */
function Orb({ tone, children }: { tone: keyof typeof ORBS; children: ReactNode }) {
  return <span className="relative flex size-11 shrink-0 items-center justify-center">
    {tone === "good" && <span className="panel-ping absolute inset-3 rounded-full bg-emerald-500/50" aria-hidden="true"/>}
    <span className={cn("relative flex size-11 items-center justify-center rounded-full border [&_svg]:size-5", ORBS[tone])}>{children}</span>
  </span>;
}
function CardTitle({ orb, title, children }: { orb: ReactNode; title: string; children: ReactNode }) {
  return <div className="flex items-start gap-4">{orb}<div className="min-w-0"><h2 className="panel-display text-xl leading-snug font-semibold">{title}</h2><p className="mt-0.5 text-sm text-muted-foreground">{children}</p></div></div>;
}

function Connection({ status, onLogout }: { status: Status | null; onLogout: () => void }) {
  if (!status) return <Surface><CardTitle orb={<Orb tone="neutral"><Bot/></Orb>} title="Robô não iniciado">Inicie o processo do robô no servidor (veja OPERACAO.md). Esta página atualiza sozinha.</CardTitle></Surface>;
  // online: true/false = the worker answered (or not) right now; null = BOT_URL/BOT_SECRET missing on the site.
  const offline = status.online === false, unknown = status.online === null;
  const switchLabel = status.state === "open" ? "Desconectar / trocar número" : status.state === "paused" ? "Gerar novo QR code" : "Trocar número (gerar novo QR code)";
  return <Surface bodyClassName="grid gap-4">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <CardTitle orb={<Orb tone={status.online ? "good" : "warn"}>{status.online ? <CircleCheck/> : <CircleAlert/>}</Orb>} title={offline ? "Robô fora do ar" : stateLabel[status.state] || status.state}>
        {status.phone ? `Número do robô: ${phone(status.phone)} · ` : ""}atualizado <span className="tabular-nums">{time(status.updated_at)}</span>
      </CardTitle>
      {!offline && status.state !== "qr" && status.state !== "logged_out" && <Button type="button" variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={onLogout}><Unplug/> {switchLabel}</Button>}
    </div>
    {offline && <Notice tone="warn" icon={CircleAlert}>O robô não está respondendo. Confira se o servidor dele está ligado. Comandos enviados agora ficam na fila até ele voltar.</Notice>}
    {unknown && <Notice tone="warn" icon={CircleAlert}>Configure BOT_URL e BOT_SECRET no site para acompanhar o robô e enviar comandos na hora (veja OPERACAO.md).</Notice>}
    {status.last_error && status.state !== "open" && <Notice tone="warn" icon={CircleAlert}>{status.last_error}</Notice>}
    {!offline && status.state === "qr" && status.qr && <div className="flex flex-wrap items-center gap-6 rounded-xl border bg-muted/40 p-5">
      {/* White tile: the code has to stay dark on white to be read by the phone, also in the dark theme. */}
      <span className="rounded-2xl border bg-white p-3 shadow-sm">
        {/* eslint-disable-next-line @next/next/no-img-element -- data: URL generated by the worker */}
        <img src={status.qr} alt="QR code para conectar o WhatsApp do robô" width={260} height={260} className="block rounded-lg"/>
      </span>
      <ol className="grid min-w-52 flex-1 gap-3 text-sm leading-relaxed text-muted-foreground [&_b]:font-semibold [&_b]:text-foreground">
        {[<>No celular do número do robô, abra o WhatsApp.</>, <>Toque em <b>Aparelhos conectados</b> › <b>Conectar um aparelho</b>.</>, <>Aponte a câmera para este código. Ele muda a cada poucos segundos.</>].map((step, i) => <li key={i} className="flex gap-3">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full border bg-card text-xs font-semibold text-foreground tabular-nums" aria-hidden="true">{i + 1}</span><span>{step}</span>
        </li>)}
      </ol>
    </div>}
  </Surface>;
}

const QUEUE_TONE: Record<string, "good" | "bad" | "live"> = { sent: "good", failed: "bad", sending: "live" };

export default function BotPanel() {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(""), [asking, setAsking] = useState(false);
  const load = useCallback(async () => {
    const response = await fetch("/api/staff/bot", { cache: "no-store" });
    if (response.status === 401) { setError("Sua sessão terminou. Entre novamente."); return; }
    if (!response.ok) throw new Error();
    setData(await response.json() as Data); setError("");
  }, []);
  useEffect(() => {
    let live = true;
    const tick = () => load().catch(() => { if (live) setError("Não foi possível atualizar. Tentando de novo…"); });
    const first = setTimeout(tick, 0), timer = setInterval(tick, 4000);
    return () => { live = false; clearTimeout(first); clearInterval(timer); };
  }, [load]);
  async function logout() {
    try { await post("logout", {}); } catch (e) { setError(e instanceof Error ? e.message : "Tente novamente."); }
  }
  return <Page>
    <PageHeader title="Robô do WhatsApp" description="Conexão do número que publica os leilões e as mensagens nos grupos. Enquetes, lances e votos ficam dentro de cada leilão."/>
    <ErrorBox>{error}</ErrorBox>
    {!data ? <Loading/> : <>
      <Connection status={data.status} onLogout={() => setAsking(true)}/>
      {/* The warning strip of the panel links here when a publication fails. */}
      <Surface title="Fila de envio" note="Últimos comandos enviados ao robô.">
        {data.outbox.length === 0 ? <EmptyState inset icon={Send} title="Nada na fila."/> : <div className="max-h-[420px] overflow-auto p-1 pr-2"><Timeline>{data.outbox.map(c => <TimelineItem key={c.id} time={time(c.sent_at || c.created_at)} tone={QUEUE_TONE[c.status] ?? "neutral"}>
          <span className={c.status === "failed" ? "text-red-800 dark:text-red-300" : undefined}><b className="font-semibold">{commandLabel[c.status] || c.status}</b> · {c.kind === "poll" ? "enquete" : c.kind === "logout" ? "desconectar" : c.kind === "image" ? (c.payload.video ? "vídeo" : "foto") : "mensagem"}{c.subject ? ` em ${c.subject}` : ""}{c.payload.text || c.payload.caption ? ` — “${(c.payload.text || c.payload.caption || "").slice(0, 60)}”` : ""}{c.error ? ` · ${c.error}` : ""}</span>
        </TimelineItem>)}</Timeline></div>}
      </Surface>
    </>}
    <Confirm open={asking} onOpenChange={setAsking} destructive title="Desconectar o número do robô?" action="Desconectar" onConfirm={() => void logout()}
      description="A sessão atual será apagada e aparecerá um novo QR code para conectar este ou outro número."/>
  </Page>;
}
