"use client";
// Everything the finished auctions recorded: money, cards, people, and how each auction and card went.
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Banknote, CircleDollarSign, Gavel, Layers, Tag, Users, Vault, Wallet } from "lucide-react";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CARD_KINDS, CARD_LANGUAGES, cardLabel, formatMoney } from "@/lib/auction";
import type { OverviewData } from "@/lib/reports";
import { formatDateTime } from "@/lib/time";
import { useState } from "react";
import { Avatar, Page, PageHeader, Pager, Reveal, SampleNotice, SampleSwitch, Stat, Surface, usePaged } from "../panel-kit";
import { ErrorBox, Loading, personText, useLoad } from "../panel-ui";

type Month = OverviewData["months"][number];
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "2026-11" → "nov/26" */
const monthLabel = (month: string) => `${MONTHS[Number(month.slice(5)) - 1]}/${month.slice(2, 4)}`;
const chartConfig = { total: { label: "Arrecadado", color: "var(--primary)" } } satisfies ChartConfig;
const TITLE = "Visão geral", ABOUT = "Tudo o que os leilões finalizados registraram, já com as correções feitas pela equipe.";
const percent = (part: number, whole: number) => whole ? `${Math.round(part / whole * 100)}%` : "—";
const num = (n: number) => n.toLocaleString("pt-BR");
const KIND_NAMES: Record<string, string> = Object.fromEntries(CARD_KINDS);
const LANGUAGE_NAMES: Record<string, string> = Object.fromEntries(CARD_LANGUAGES.map(l => [l[0], l[1]]));
/** How far the sale went from the reference price: "+12%" in green, "-8%" in red. */
function Versus({ amount, base }: { amount: number; base: number | null }) {
  if (!base) return <span className="text-muted-foreground">—</span>;
  const diff = Math.round((amount - base) / base * 100);
  return <span className={diff > 0 ? "text-emerald-700 dark:text-emerald-400" : diff < 0 ? "text-red-700 dark:text-red-400" : "text-muted-foreground"}>{diff > 0 ? "+" : ""}{diff}%</span>;
}
/** Text link to a real record; plain text for the made-up ones, which lead nowhere. */
function Open({ href, sample, className, children }: { href: string; sample: boolean; className?: string; children: React.ReactNode }) {
  return sample ? <span className={className}>{children}</span> : <Link href={href} className={`${className ?? ""} hover:text-primary hover:underline`}>{children}</Link>;
}

/** Share of the money per kind of card or language: a bar per row, sized by its part of the total. */
function Breakdown({ title, note, rows }: { title: string; note: string; rows: { key: string; label: string; cards: number; sold: number; total_cents: number }[] }) {
  const total = rows.reduce((sum, r) => sum + r.total_cents, 0);
  return <Surface title={title} note={note}>
    {rows.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">Sem cartas publicadas ainda.</p> : <ul className="grid gap-4">{rows.map(r => <li key={r.key} className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm"><span className="font-semibold">{r.label}</span><span className="font-semibold tabular-nums">{formatMoney(r.total_cents)}</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${percent(r.total_cents, total)} do total arrecadado`}><div className="h-full rounded-full bg-primary" style={{ width: `${total ? Math.max(2, r.total_cents / total * 100) : 0}%` }}/></div>
      <p className="text-xs text-muted-foreground tabular-nums">{percent(r.total_cents, total)} do total · {r.sold} de {r.cards} arrematadas ({percent(r.sold, r.cards)})</p>
    </li>)}</ul>}
  </Surface>;
}

export default function Overview() {
  const [forced, setForced] = useState(false);
  const { data, error } = useLoad<OverviewData>(`/api/staff/overview${forced ? "?sample=1" : ""}`);
  // The lists arrive whole (up to 100 rows each) and are shown a page at a time.
  const auctionsPage = usePaged(data?.auctions ?? []), topPage = usePaged(data?.top ?? []), disputedPage = usePaged(data?.disputed ?? []), buyersPage = usePaged(data?.buyers ?? []);
  if (!data) return <Page><PageHeader title={TITLE} description={ABOUT}/>{error ? <ErrorBox>{error}</ErrorBox> : <Loading/>}</Page>;
  const { totals, months, sample } = data;
  const chart = months.map(m => ({ ...m, label: monthLabel(m.month), total: m.total_cents / 100 }));
  const overBase = totals.base_cents ? Math.round((totals.total_cents - totals.base_cents) / totals.base_cents * 100) : null;
  return <Page>
    <PageHeader title={TITLE} description={ABOUT}><SampleSwitch on={forced} onChange={setForced} hidden={sample && !forced}/></PageHeader>
    <ErrorBox>{error}</ErrorBox>
    {sample && <SampleNotice>{forced ? "Estes números são inventados, só para avaliar a tela." : "Nenhum leilão foi finalizado ainda: os números abaixo são inventados, para mostrar como a tela fica. Eles somem sozinhos quando o primeiro leilão for encerrado."}</SampleNotice>}

    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Stat icon={Banknote} label="Total arrematado" count={totals.total_cents} format={formatMoney} note={`${totals.auctions} ${totals.auctions === 1 ? "leilão finalizado" : "leilões finalizados"}`}/>
      <Stat icon={CircleDollarSign} delay={0.05} label="Recebido" count={totals.paid_cents} format={formatMoney} note={`${percent(totals.paid_cents, totals.total_cents)} do total arrematado`}/>
      <Stat icon={Wallet} delay={0.1} label="A receber" count={totals.pending_cents} format={formatMoney} note="Arremates ainda sem pagamento confirmado"/>
      {totals.sold ? <Stat icon={Tag} delay={0.15} label="Valor médio por carta" count={Math.round(totals.total_cents / totals.sold)} format={formatMoney} note={overBase === null ? undefined : `${overBase > 0 ? "+" : ""}${overBase}% sobre o valor de referência`}/>
        : <Stat icon={Tag} delay={0.15} label="Valor médio por carta" value="—"/>}
      <Stat icon={Layers} delay={0.05} label="Cartas arrematadas" count={totals.sold} format={num} note={`${percent(totals.sold, totals.published)} das ${num(totals.published)} publicadas`}/>
      <Stat icon={Gavel} delay={0.1} label="Lances" count={totals.bids} format={num} note={totals.published ? `${(totals.bids / totals.published).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} por carta publicada` : undefined}/>
      <Stat icon={Users} delay={0.15} label="Pessoas que participaram" count={totals.participants} format={num} note={`${num(totals.buyers)} ${totals.buyers === 1 ? "arrematou" : "arremataram"} ao menos uma carta`}/>
      <Stat icon={Vault} delay={0.2} label="No cofre" count={totals.vault_cards} format={num} note={`${num(totals.shipped_cards)} ${totals.shipped_cards === 1 ? "carta já enviada" : "cartas já enviadas"}`}/>
    </div>

    <Reveal delay={0.1} className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-3">
      <Surface className="lg:col-span-2" title="Arrecadação por mês" note="Pelo mês de encerramento do leilão, nos últimos 12 meses com leilões.">
        <ChartContainer config={chartConfig} className="aspect-auto h-64 w-full">
          <BarChart data={chart} margin={{ top: 8, right: 8, left: 8, bottom: 0 }} accessibilityLayer>
            <defs><linearGradient id="overview-bar" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--color-total)" stopOpacity={1}/><stop offset="100%" stopColor="var(--color-total)" stopOpacity={0.45}/></linearGradient></defs>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3"/>
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8}/>
            <YAxis tickLine={false} axisLine={false} width={72} tickFormatter={(value: number) => `R$ ${value.toLocaleString("pt-BR", { notation: "compact" })}`}/>
            <ChartTooltip cursor={{ fill: "var(--muted)" }} content={({ active, payload }) => {
              const month = active ? payload?.[0]?.payload as (Month & { label: string }) | undefined : undefined;
              return month ? <div className="rounded-xl border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
                <p className="font-semibold text-muted-foreground">{month.label}</p><p className="panel-display text-base font-semibold tabular-nums">{formatMoney(month.total_cents)}</p>
                <p className="text-muted-foreground">{month.sold} {month.sold === 1 ? "carta" : "cartas"} em {month.auctions} {month.auctions === 1 ? "leilão" : "leilões"}</p>
              </div> : null;
            }}/>
            <Bar dataKey="total" fill="url(#overview-bar)" radius={[6, 6, 0, 0]} maxBarSize={28}/>
          </BarChart>
        </ChartContainer>
        <details className="group mt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-primary">Ver os números em tabela</summary>
          <div className="mt-3 overflow-hidden rounded-xl border">
            <Table>
              <TableHeader><TableRow><TableHead>Mês</TableHead><TableHead className="text-right">Leilões</TableHead><TableHead className="text-right">Cartas arrematadas</TableHead><TableHead className="text-right">Arrecadado</TableHead></TableRow></TableHeader>
              <TableBody>{months.map(m => <TableRow key={m.month}><TableCell>{monthLabel(m.month)}</TableCell><TableCell className="text-right tabular-nums">{m.auctions}</TableCell><TableCell className="text-right tabular-nums">{m.sold}</TableCell><TableCell className="text-right tabular-nums">{formatMoney(m.total_cents)}</TableCell></TableRow>)}</TableBody>
            </Table>
          </div>
        </details>
      </Surface>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <Breakdown title="Por tipo de carta" note="Parte do total arrecadado." rows={data.kinds.map(k => ({ ...k, key: k.kind, label: KIND_NAMES[k.kind] ?? k.kind }))}/>
        <Breakdown title="Por idioma" note="Parte do total arrecadado." rows={data.languages.map(l => ({ ...l, key: l.language, label: LANGUAGE_NAMES[l.language] ?? l.language }))}/>
      </div>
    </Reveal>

    <Reveal delay={0.15}><Surface flush title="Leilão por leilão" note="Do mais recente para o mais antigo. Um lance é um voto com valor, feito antes do encerramento.">
      {data.auctions.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Nenhum leilão finalizado ainda.</p> : <Table>
        <TableHeader><TableRow>
          <TableHead>Leilão</TableHead><TableHead className="text-right">Valor arrematado</TableHead><TableHead className="text-right">Sobre a referência</TableHead><TableHead className="text-right">Cartas vendidas</TableHead>
          <TableHead className="text-right">Lances</TableHead><TableHead className="text-right">Participantes</TableHead><TableHead className="text-right">Compradores</TableHead><TableHead className="text-right">Média por carta</TableHead>
        </TableRow></TableHeader>
        <TableBody>{auctionsPage.rows.map(a => <TableRow key={a.id}>
          <TableCell className="max-w-72 min-w-52 whitespace-normal"><Open href={`/equipe/leiloes/${a.id}`} sample={sample} className="font-semibold">{a.name}</Open><span className="block text-xs text-muted-foreground">{a.ends_at ? formatDateTime(a.ends_at) : "—"}</span></TableCell>
          <TableCell className="text-right font-semibold tabular-nums">{a.total_cents ? formatMoney(a.total_cents) : "—"}</TableCell>
          <TableCell className="text-right tabular-nums"><Versus amount={a.total_cents} base={a.base_cents}/></TableCell>
          <TableCell className="text-right tabular-nums">{a.sold} <span className="text-muted-foreground">de {a.cards} ({percent(a.sold, a.cards)})</span></TableCell>
          <TableCell className="text-right tabular-nums">{a.bids}</TableCell><TableCell className="text-right tabular-nums">{a.participants}</TableCell><TableCell className="text-right tabular-nums">{a.buyers}</TableCell>
          <TableCell className="text-right tabular-nums">{a.sold ? formatMoney(Math.round(a.total_cents / a.sold)) : "—"}</TableCell>
        </TableRow>)}</TableBody>
      </Table>}
      <Pager {...auctionsPage.pager} label="Leilão por leilão"/>
    </Surface></Reveal>

    <Reveal delay={0.2} className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
      <Surface flush title="Maiores arremates" note="As cartas vendidas pelos maiores valores, comparadas com o valor de referência.">
        {data.top.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Nenhuma carta arrematada ainda.</p> : <Table>
          <TableHeader><TableRow><TableHead>Carta</TableHead><TableHead>Comprador</TableHead><TableHead className="text-right">Arremate</TableHead><TableHead className="text-right">Sobre a referência</TableHead></TableRow></TableHeader>
          <TableBody>{topPage.rows.map(c => <TableRow key={c.id}>
            <TableCell className="whitespace-normal"><span className="font-medium">{cardLabel(c)}</span>{c.state && <span className="text-muted-foreground"> · {c.state}</span>}<Open href={`/equipe/leiloes/${c.auction_id}`} sample={sample} className="block text-xs text-muted-foreground">{c.auction_name}</Open></TableCell>
            <TableCell className="whitespace-normal">{c.buyer ?? "—"}</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">{formatMoney(c.amount_cents)}</TableCell>
            <TableCell className="text-right tabular-nums"><Versus amount={c.amount_cents} base={c.base_cents}/></TableCell>
          </TableRow>)}</TableBody>
        </Table>}
        <Pager {...topPage.pager} label="Maiores arremates"/>
      </Surface>
      <Surface flush title="Cartas mais disputadas" note="Pela quantidade de lances válidos.">
        {data.disputed.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Nenhum lance registrado ainda.</p> : <Table>
          <TableHeader><TableRow><TableHead>Carta</TableHead><TableHead className="text-right">Lances</TableHead><TableHead className="text-right">Pessoas</TableHead><TableHead className="text-right">Arremate</TableHead></TableRow></TableHeader>
          <TableBody>{disputedPage.rows.map(c => <TableRow key={c.id}>
            <TableCell className="whitespace-normal"><span className="font-medium">{cardLabel(c)}</span><Open href={`/equipe/leiloes/${c.auction_id}`} sample={sample} className="block text-xs text-muted-foreground">{c.auction_name}</Open></TableCell>
            <TableCell className="text-right tabular-nums">{c.bids}</TableCell><TableCell className="text-right tabular-nums">{c.bidders}</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">{c.amount_cents ? formatMoney(c.amount_cents) : "—"}</TableCell>
          </TableRow>)}</TableBody>
        </Table>}
        <Pager {...disputedPage.pager} label="Cartas mais disputadas"/>
      </Surface>
    </Reveal>

    <Reveal delay={0.25}><Surface flush title="Quem mais arrematou" note="Clientes com perfil, pelo total arrematado em todos os leilões.">
      {data.buyers.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Ainda ninguém arrematou uma carta.</p> : <Table>
        <TableHeader><TableRow><TableHead>Cliente</TableHead><TableHead className="text-right">Leilões com arremate</TableHead><TableHead className="text-right">Cartas</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">Parte do total</TableHead></TableRow></TableHeader>
        <TableBody>{buyersPage.rows.map((b, i) => <TableRow key={sample ? i : b.id}>
          <TableCell className="whitespace-normal"><Link href={`/equipe/clientes/${b.id}`} className="flex items-center gap-2.5 font-medium hover:text-primary"><Avatar name={personText(b)} className="size-7 text-[11px]"/>{personText(b)}</Link></TableCell>
          <TableCell className="text-right tabular-nums">{b.auctions}</TableCell><TableCell className="text-right tabular-nums">{b.cards}</TableCell>
          <TableCell className="text-right font-semibold tabular-nums">{formatMoney(b.total_cents)}</TableCell><TableCell className="text-right text-muted-foreground tabular-nums">{percent(b.total_cents, totals.total_cents)}</TableCell>
        </TableRow>)}</TableBody>
      </Table>}
      <Pager {...buyersPage.pager} label="Quem mais arrematou"/>
    </Surface></Reveal>
  </Page>;
}
