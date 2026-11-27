"use client";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { useLoad } from "./panel-ui";

type Health = { bot: { running: boolean; connected: boolean; state: string | null } | null; failed: { messages: number; auctions: number; total: number } };

/** Warning strip on every panel page while the bot is down or unlinked, or a send failed in the last 24 hours. */
export default function HealthBanner() {
  const { data } = useLoad<Health>("/api/staff/health", 60_000);
  if (!data) return null;
  const alerts: { text: string; href: string; action: string }[] = [];
  if (data.bot && !data.bot.running) alerts.push({ text: "O robô do WhatsApp está fora do ar: nada é publicado e os leilões não recebem votos.", href: "/equipe/robo", action: "Ver o robô" });
  else if (data.bot && !data.bot.connected) alerts.push({ text: "O robô está ligado, mas desconectado do WhatsApp. Envios ficam na fila até reconectar.", href: "/equipe/robo", action: "Conectar" });
  if (data.failed.auctions > 0) alerts.push({ text: `${data.failed.auctions} ${data.failed.auctions === 1 ? "publicação de leilão falhou" : "publicações de leilão falharam"} nas últimas 24 horas.`, href: "/equipe/robo", action: "Ver a fila de envio" });
  if (data.failed.messages > 0) alerts.push({ text: `${data.failed.messages} ${data.failed.messages === 1 ? "envio de mensagem falhou" : "envios de mensagens falharam"} nas últimas 24 horas.`, href: "/equipe/mensagens", action: "Ver mensagens" });
  if (!alerts.length) return null;
  return <div role="status" className="grid gap-1 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-950">
    {alerts.map(alert => <p key={alert.text} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <TriangleAlert className="size-4 shrink-0 text-amber-700" aria-hidden="true"/> <span>{alert.text}</span>
      <Link href={alert.href} className="font-semibold underline">{alert.action}</Link>
    </p>)}
  </div>;
}
