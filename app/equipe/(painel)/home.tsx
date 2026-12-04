"use client";
// Staff home: the two things the team does most (create an auction, talk to the group through the bot),
// then how the last auctions went and how the groups are growing.
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ArrowRight, Banknote, CalendarClock, Gavel, Layers, MessagesSquare, Plus, Send, TrendingUp, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/auction";
import type { AuctionResult, GrowthSeries, HomeData } from "@/lib/reports";
import { formatDateTime } from "@/lib/time";
import { Notice, Page, PageHeader, PillTabs, Reveal, SampleNotice, SampleSwitch, Stat, Surface } from "./panel-kit";
import { Confirm, ErrorBox, Field, Loading, Pick, StatusBadge, api, errorText, groupOptions, useLoad, type Group } from "./panel-ui";

const TITLE = "Início", ABOUT = "Crie um leilão, fale com o grupo e veja como foram os últimos resultados.";
const BODY_MAX = 4000;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** "2026-12-03" → "03/12" */
const dayLabel = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}`;

/** Sends one text message to a group right away. Images, polls and scheduling live in the Mensagens page. */
function QuickMessage({ groups }: { groups: Group[] }) {
  const [groupJid, setGroupJid] = useState(groups.length === 1 ? groups[0].jid : ""), [body, setBody] = useState(""), [mentionAll, setMentionAll] = useState(false);
  const [ask, setAsk] = useState(false), [busy, setBusy] = useState(false);
  const group = groups.find(g => g.jid === groupJid), ready = Boolean(group) && body.trim().length > 0;
  async function send() {
    setBusy(true);
    try {
      await api("/api/staff/messages", "POST", { intent: "send", groupJid, body: body.trim(), mentionAll, images: [], poll: null, date: "", time: "" });
      toast.success(`Mensagem enviada para ${group?.subject ?? "o grupo"}.`);
      setBody(""); setMentionAll(false);
    } catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  }
  const more = <Button asChild variant="ghost" size="sm"><Link href="/equipe/mensagens">Imagens, enquete e agendamento <ArrowRight/></Link></Button>;
  if (!groups.length) return <Surface title="Mensagem pelo robô" actions={more}>
    <Notice tone="warn" icon={MessagesSquare}>O robô ainda não está em nenhum grupo. Conecte o WhatsApp e adicione o número ao grupo em <Link href="/equipe/robo" className="font-semibold underline">Robô</Link> para enviar mensagens daqui.</Notice>
  </Surface>;
  return <Surface title="Mensagem pelo robô" note="Texto simples, enviado agora." actions={more} bodyClassName="grid gap-4">
    <Field label="Grupo" htmlFor="home-message-group">
      <Pick id="home-message-group" value={groupJid} onChange={setGroupJid} options={groupOptions(groups)} placeholder="Escolha o grupo"/>
    </Field>
    <Field label="Mensagem" htmlFor="home-message-body" hint={`${body.length} de ${BODY_MAX.toLocaleString("pt-BR")} caracteres. Aceita a formatação do WhatsApp: *negrito*, _itálico_.`}>
      <Textarea id="home-message-body" value={body} onChange={e => setBody(e.target.value.slice(0, BODY_MAX))} rows={5} placeholder="Ex.: Leilão de hoje começa às 20h. Já tem carta nova nos spoilers!"/>
    </Field>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <label className="flex cursor-pointer items-center gap-2 text-sm"><Checkbox checked={mentionAll} onCheckedChange={checked => setMentionAll(checked === true)}/> Marcar todos do grupo</label>
      <Button disabled={!ready || busy} onClick={() => setAsk(true)}><Send/> {busy ? "Enviando…" : "Enviar agora"}</Button>
    </div>
    <Confirm open={ask} onOpenChange={setAsk} title="Enviar esta mensagem agora?" action="Enviar mensagem" onConfirm={() => void send()}
      description={<>A mensagem será publicada em <b>{group?.subject}</b>{mentionAll ? ", marcando todos os participantes" : ""}. Depois de enviada, não dá para editar nem apagar pelo painel.</>}/>
  </Surface>;
}

/** Shortcut to the auction editor, with what is already on the way underneath. */
function NextAuctions({ upcoming }: { upcoming: HomeData["upcoming"] }) {
  return <Surface flush className="flex flex-col">
    <div className="relative overflow-hidden border-b p-5">
      <div className="panel-dots panel-fade-corner pointer-events-none absolute inset-0" aria-hidden="true"/>
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="panel-display text-lg leading-snug font-semibold">Novo leilão</h2>
          <p className="mt-1 max-w-sm text-sm text-pretty text-muted-foreground">Cadastre as cartas, escolha o grupo e o horário. O robô publica as enquetes e registra os arremates.</p>
        </div>
        <Button asChild size="lg"><Link href="/equipe/leiloes/novo"><Plus/> Criar leilão</Link></Button>
      </div>
    </div>
    {upcoming.length === 0 ? <p className="px-5 py-6 text-sm text-muted-foreground">Nenhum leilão em rascunho, programado ou em andamento.</p> : <ul>
      {upcoming.map(a => <li key={a.id} className="relative flex items-center justify-between gap-3 border-b px-5 py-3 transition-colors last:border-0 hover:bg-muted/50">
        <div className="min-w-0">
          <Link href={`/equipe/leiloes/${a.id}`} className="block truncate text-sm font-semibold after:absolute after:inset-0">{a.name}</Link>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><CalendarClock className="size-3.5"/>{a.starts_at ? formatDateTime(a.starts_at) : "Sem data"} · {plural(a.cards, "carta", "cartas")}</p>
        </div>
        <StatusBadge status={a.status}/>
      </li>)}
    </ul>}
    <div className="mt-auto border-t px-5 py-3"><Link href="/equipe/leiloes" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">Ver todos os leilões <ArrowRight className="size-4"/></Link></div>
  </Surface>;
}

function Results({ auctions, sample }: { auctions: AuctionResult[]; sample: boolean }) {
  const sum = (key: "total_cents" | "sold" | "cards") => auctions.reduce((total, a) => total + a[key], 0);
  return <Surface flush title="Resultados dos últimos leilões" note="Leilões finalizados, do mais recente para o mais antigo."
    actions={<Button asChild variant="ghost" size="sm"><Link href="/equipe/resumo">Visão geral completa <ArrowRight/></Link></Button>}>
    {auctions.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Os resultados aparecem aqui quando o primeiro leilão for encerrado.</p> : <Table>
      <TableHeader><TableRow>
        <TableHead>Leilão</TableHead><TableHead className="text-right">Valor arrematado</TableHead><TableHead className="text-right">Cartas vendidas</TableHead>
        <TableHead className="text-right">Pessoas que participaram</TableHead><TableHead className="text-right">Compradores</TableHead>
      </TableRow></TableHeader>
      <TableBody>{auctions.map(a => <TableRow key={a.id}>
        <TableCell className="max-w-80 min-w-52 whitespace-normal">
          {sample ? <span className="font-semibold">{a.name}</span> : <Link href={`/equipe/leiloes/${a.id}`} className="font-semibold hover:text-primary">{a.name}</Link>}
          <span className="block text-xs text-muted-foreground">{a.ends_at ? `Encerrado em ${formatDateTime(a.ends_at)}` : "—"}</span>
        </TableCell>
        <TableCell className="text-right font-semibold tabular-nums">{a.total_cents ? formatMoney(a.total_cents) : "—"}</TableCell>
        <TableCell className="text-right tabular-nums">{a.sold} <span className="text-muted-foreground">de {a.cards}</span></TableCell>
        <TableCell className="text-right tabular-nums">{a.participants}</TableCell>
        <TableCell className="text-right tabular-nums">{a.buyers}</TableCell>
      </TableRow>)}</TableBody>
      {auctions.length > 1 && <TableFooter><TableRow>
        <TableCell>{plural(auctions.length, "leilão", "leilões")}</TableCell><TableCell className="text-right tabular-nums">{formatMoney(sum("total_cents"))}</TableCell>
        <TableCell className="text-right tabular-nums">{sum("sold")} de {sum("cards")}</TableCell><TableCell colSpan={2}/>
      </TableRow></TableFooter>}
    </Table>}
  </Surface>;
}

const growthConfig = { size: { label: "Pessoas no grupo", color: "var(--primary)" } } satisfies ChartConfig;
function Growth({ growth }: { growth: GrowthSeries[] }) {
  const [picked, setPicked] = useState(""), series = growth.find(g => g.jid === picked) ?? growth[0];
  if (!series) return <Surface title="Crescimento do grupo"><p className="py-4 text-center text-sm text-muted-foreground">O acompanhamento começa quando o robô entrar em um grupo.</p></Surface>;
  const { points } = series, first = points[0], gained = first ? series.size - first.size : 0;
  return <Surface title="Crescimento do grupo" note="Quantidade de pessoas no grupo, registrada pelo robô a cada dia em que ela muda."
    actions={growth.length > 1 ? <PillTabs label="Grupo" value={series.jid} onChange={setPicked} items={growth.map(g => ({ value: g.jid, label: g.subject }))}/> : undefined}>
    <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <dl className="grid gap-4">
        <div>
          <dt className="text-xs font-semibold text-muted-foreground">{series.subject}</dt>
          <dd className="panel-display mt-1 text-4xl leading-none font-semibold tabular-nums">{series.size.toLocaleString("pt-BR")}</dd>
          <dd className="mt-1 text-sm text-muted-foreground">pessoas hoje</dd>
        </div>
        {first && points.length > 1 && <div>
          <dt className="text-xs font-semibold text-muted-foreground">Desde {dayLabel(first.day)}</dt>
          <dd className={`mt-1 flex items-center gap-1.5 text-sm font-semibold tabular-nums ${gained > 0 ? "text-emerald-700 dark:text-emerald-400" : gained < 0 ? "text-red-700 dark:text-red-400" : ""}`}>
            <TrendingUp className={`size-4 ${gained < 0 ? "rotate-180" : ""}`} aria-hidden="true"/>
            {gained > 0 ? "+" : ""}{gained.toLocaleString("pt-BR")} {Math.abs(gained) === 1 ? "pessoa" : "pessoas"}{first.size > 0 ? ` (${gained > 0 ? "+" : ""}${Math.round(gained / first.size * 100)}%)` : ""}
          </dd>
        </div>}
      </dl>
      {points.length < 2 ? <Notice tone="neutral" icon={TrendingUp}>O acompanhamento começou agora. A linha aparece conforme o tamanho do grupo for registrado nos próximos dias.</Notice>
        : <ChartContainer config={growthConfig} className="aspect-auto h-56 w-full">
          <LineChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3"/>
            <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={32} tickFormatter={dayLabel}/>
            <YAxis tickLine={false} axisLine={false} width={44} allowDecimals={false} domain={["auto", "auto"]}/>
            <ChartTooltip cursor={{ stroke: "var(--border)" }} content={({ active, payload }) => {
              const point = active ? payload?.[0]?.payload as { day: string; size: number } | undefined : undefined;
              return point ? <div className="rounded-xl border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
                <p className="font-semibold text-muted-foreground">{dayLabel(point.day)}/{point.day.slice(0, 4)}</p>
                <p className="panel-display text-base font-semibold tabular-nums">{plural(point.size, "pessoa", "pessoas")}</p>
              </div> : null;
            }}/>
            <Line dataKey="size" type="monotone" stroke="var(--color-size)" strokeWidth={2} dot={points.length <= 20 ? { r: 3, fill: "var(--card)", strokeWidth: 2 } : false} activeDot={{ r: 5 }} isAnimationActive={false}/>
          </LineChart>
        </ChartContainer>}
    </div>
  </Surface>;
}

export default function Home() {
  const [forced, setForced] = useState(false);
  const { data, error } = useLoad<HomeData>(`/api/staff/home${forced ? "?sample=1" : ""}`, 60_000);
  if (!data) return <Page><PageHeader title={TITLE} description={ABOUT}/>{error ? <ErrorBox>{error}</ErrorBox> : <Loading/>}</Page>;
  const { groups, upcoming, auctions, totals, growth, sample } = data, last = auctions[0];
  return <Page>
    <PageHeader title={TITLE} description={ABOUT}>
      {/* With nothing real to go back to, the examples are already on screen and the switch would do nothing. */}
      <SampleSwitch on={forced} onChange={setForced} hidden={!forced && sample.auctions && sample.growth}/>
      <Button asChild><Link href="/equipe/leiloes/novo"><Gavel/> Novo leilão</Link></Button>
    </PageHeader>
    <ErrorBox>{error}</ErrorBox>

    <Reveal delay={0.05} className="grid grid-cols-[minmax(0,1fr)] items-stretch gap-6 lg:grid-cols-2">
      <NextAuctions upcoming={upcoming}/>
      <QuickMessage groups={groups}/>
    </Reveal>

    {sample.auctions && <SampleNotice>{forced ? "Estes resultados são inventados, só para avaliar a tela." : "Nenhum leilão foi finalizado ainda: os resultados abaixo são inventados, para mostrar como a tela fica. Eles somem sozinhos quando o primeiro leilão for encerrado."}</SampleNotice>}
    {last && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Stat icon={Banknote} label="Último leilão" count={last.total_cents} format={formatMoney} note={last.name}/>
      <Stat icon={Layers} delay={0.05} label="Cartas vendidas" count={last.sold} note={`de ${plural(last.cards, "carta publicada", "cartas publicadas")} no último leilão`}/>
      <Stat icon={Users} delay={0.1} label="Pessoas que participaram" count={last.participants} note={`${plural(last.bids, "lance", "lances")} no último leilão`}/>
      <Stat icon={Wallet} delay={0.15} label="A receber" count={totals.pending_cents} format={formatMoney}
        note={<>{plural(totals.pending_cards, "carta aguardando pagamento", "cartas aguardando pagamento")} · {totals.vault_cards} no cofre · {plural(totals.open_shipments, "envio aberto", "envios abertos")}</>}/>
    </div>}
    <Reveal delay={0.1}><Results auctions={auctions} sample={sample.auctions}/></Reveal>

    {sample.growth && !sample.auctions && <SampleNotice>O robô ainda não está em nenhum grupo: o crescimento abaixo é inventado e some quando o primeiro grupo for registrado.</SampleNotice>}
    <Reveal delay={0.15}><Growth growth={growth}/></Reveal>
  </Page>;
}
