import Link from "next/link";
import { ArrowRight, TriangleAlert } from "lucide-react";

export type Health = { bot: { running: boolean; connected: boolean; state: string | null } | null; failed: { messages: number; auctions: number; total: number } };

/** Warning strip on every panel page while the bot is down or unlinked, or a send failed in the last 24 hours. */
export default function HealthBanner({ data }: { data: Health | null }) {
  if (!data) return null;
  const alerts: { text: string; href: string; action: string }[] = [];
  if (data.bot && !data.bot.running) alerts.push({ text: "O robô do WhatsApp está fora do ar: nada é publicado e os leilões não recebem votos.", href: "/equipe/robo", action: "Ver o robô" });
  else if (data.bot && !data.bot.connected) alerts.push({ text: "O robô está ligado, mas desconectado do WhatsApp. Envios ficam na fila até reconectar.", href: "/equipe/robo", action: "Conectar" });
  if (data.failed.auctions > 0) alerts.push({ text: `${data.failed.auctions} ${data.failed.auctions === 1 ? "publicação de leilão falhou" : "publicações de leilão falharam"} nas últimas 24 horas.`, href: "/equipe/robo", action: "Ver a fila de envio" });
  if (data.failed.messages > 0) alerts.push({ text: `${data.failed.messages} ${data.failed.messages === 1 ? "envio de mensagem falhou" : "envios de mensagens falharam"} nas últimas 24 horas.`, href: "/equipe/mensagens", action: "Ver mensagens" });
  if (!alerts.length) return null;
  return <div role="status" className="relative z-10 grid gap-1.5 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-950 sm:px-6 dark:text-amber-100">
    {alerts.map(alert => <p key={alert.text} className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
      <TriangleAlert className="size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true"/> <span>{alert.text}</span>
      <Link href={alert.href} className="group inline-flex items-center gap-1 font-semibold underline-offset-4 hover:underline">{alert.action} <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5"/></Link>
    </p>)}
  </div>;
}
