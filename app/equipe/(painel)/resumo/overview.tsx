"use client";
// Everything the finished auctions recorded, one subject at a time: the general picture, the money, the cards,
// the clients and the owners of the cards. Each group opens with its own headline numbers.
import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ArrowRight, Banknote, CircleDollarSign, Gavel, HandCoins, Handshake, LayoutGrid, Layers, Percent, ShoppingBag, Tag, Trophy, UserCheck, Users, Vault, Wallet } from "lucide-react";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CARD_KINDS, CARD_LANGUAGES, formatMoney } from "@/lib/auction";
import type { OverviewData } from "@/lib/reports";
import { formatDateTime } from "@/lib/time";
import { Avatar, CardName, Page, PageHeader, Pager, PillTabs, Reveal, SampleNotice, SampleSwitch, Stat, Surface, usePaged } from "../panel-kit";
import { ErrorBox, Loading, personText, useLoad } from "../panel-ui";

type Month = OverviewData["months"][number];
const GROUPS = [
  { value: "geral", label: "Geral", icon: LayoutGrid },
  { value: "financeiro", label: "Financeiro", icon: Banknote },
  { value: "cartas", label: "Cartas", icon: Layers },
  { value: "clientes", label: "Clientes", icon: Users },
  { value: "donos", label: "Donos das cartas", icon: Handshake },
] as const;
type Group = typeof GROUPS[number]["value"];
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "2026-11" → "nov/26" */
const monthLabel = (month: string) => `${MONTHS[Number(month.slice(5)) - 1]}/${month.slice(2, 4)}`;
const chartConfig = { total: { label: "Arrecadado", color: "var(--primary)" } } satisfies ChartConfig;
const TITLE = "Visão geral", ABOUT = "Tudo o que os leilões finalizados registraram, já com as correções feitas pela equipe.";
const percent = (part: number, whole: number) => whole ? `${Math.round(part / whole * 100)}%` : "—";
const num = (n: number) => n.toLocaleString("pt-BR");
const decimal = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const KIND_NAMES: Record<string, string> = Object.fromEntries(CARD_KINDS);
const LANGUAGE_NAMES: Record<string, string> = Object.fromEntries(CARD_LANGUAGES.map(l => [l[0], l[1]]));
const RIGHT = "text-right tabular-nums";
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
/** The row of headline numbers that opens each group. */
const Tiles = ({ children }: { children: React.ReactNode }) => <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>;
const Empty = ({ children }: { children: React.ReactNode }) => <p className="p-8 text-center text-sm text-muted-foreground">{children}</p>;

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
  const [forced, setForced] = useState(false), [group, setGroup] = useState<Group>("geral");
  const { data, error } = useLoad<OverviewData>(`/api/staff/overview${forced ? "?sample=1" : ""}`);
  // The lists arrive whole (up to 100 rows each) and are shown a page at a time.
  const auctionsPage = usePaged(data?.auctions ?? []), moneyPage = usePaged(data?.auctions ?? []), topPage = usePaged(data?.top ?? []), disputedPage = usePaged(data?.disputed ?? []), buyersPage = usePaged(data?.buyers ?? []);
  if (!data) return <Page><PageHeader title={TITLE} description={ABOUT}/>{error ? <ErrorBox>{error}</ErrorBox> : <Loading/>}</Page>;
  const { totals, months, sample } = data;
  const chart = months.map(m => ({ ...m, label: monthLabel(m.month), total: m.total_cents / 100 }));
  const overBase = totals.base_cents ? Math.round((totals.total_cents - totals.base_cents) / totals.base_cents * 100) : null;
  const last = data.auctions[0];
  const named = data.owners.filter(o => o.id), ownerless = data.owners.find(o => !o.id);
  const owned = { total: named.reduce((sum, o) => sum + o.total_cents, 0), commission: named.reduce((sum, o) => sum + o.commission_cents, 0), payout: named.reduce((sum, o) => sum + o.payout_cents, 0), sold: named.reduce((sum, o) => sum + o.sold, 0) };
  const auctionCell = (a: OverviewData["auctions"][number]) => <TableCell className="max-w-72 min-w-52 whitespace-normal">
    <Open href={`/equipe/leiloes/${a.id}`} sample={sample} className="font-semibold">{a.name}</Open><span className="block text-xs text-muted-foreground">{a.ends_at ? formatDateTime(a.ends_at) : "—"}</span>
  </TableCell>;
  return <Page>
    <PageHeader title={TITLE} description={ABOUT}><SampleSwitch on={forced} onChange={setForced} hidden={sample && !forced}/></PageHeader>
    <ErrorBox>{error}</ErrorBox>
    {sample && <SampleNotice>{forced ? "Estes números são inventados, só para avaliar a tela." : "Nenhum leilão foi finalizado ainda: os números abaixo são inventados, para mostrar como a tela fica. Eles somem sozinhos quando o primeiro leilão for encerrado."}</SampleNotice>}
    <Reveal delay={0.05}><PillTabs value={group} onChange={setGroup} items={GROUPS} label="Assunto da visão geral"/></Reveal>

    {group === "geral" && <div role="tabpanel" aria-label="Geral" className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Tiles>
        <Stat icon={Gavel} label="Leilões finalizados" count={totals.auctions} format={num} note={last?.ends_at ? `O último terminou em ${formatDateTime(last.ends_at)}` : undefined}/>
        <Stat icon={Banknote} delay={0.05} label="Total arrematado" count={totals.total_cents} format={formatMoney} note={`${percent(totals.paid_cents, totals.total_cents)} já recebido`}/>
        <Stat icon={Layers} delay={0.1} label="Cartas arrematadas" count={totals.sold} format={num} note={`${percent(totals.sold, totals.published)} das ${num(totals.published)} publicadas`}/>
        <Stat icon={Users} delay={0.15} label="Pessoas que participaram" count={totals.participants} format={num} note={`${num(totals.buyers)} ${totals.buyers === 1 ? "arrematou" : "arremataram"} ao menos uma carta`}/>
      </Tiles>
      <Reveal delay={0.1}><Surface flush title="Leilão por leilão" note="Do mais recente para o mais antigo. Um lance é um voto com valor, feito antes do encerramento.">
        {data.auctions.length === 0 ? <Empty>Nenhum leilão finalizado ainda.</Empty> : <Table>
          <TableHeader><TableRow>
            <TableHead>Leilão</TableHead><TableHead className="text-right">Valor arrematado</TableHead><TableHead className="text-right">Cartas vendidas</TableHead>
            <TableHead className="text-right">Lances</TableHead><TableHead className="text-right">Participantes</TableHead><TableHead className="text-right">Compradores</TableHead>
          </TableRow></TableHeader>
          <TableBody>{auctionsPage.rows.map(a => <TableRow key={a.id}>
            {auctionCell(a)}
            <TableCell className={`${RIGHT} font-semibold`}>{a.total_cents ? formatMoney(a.total_cents) : "—"}</TableCell>
            <TableCell className={RIGHT}>{a.sold} <span className="text-muted-foreground">de {a.cards} ({percent(a.sold, a.cards)})</span></TableCell>
            <TableCell className={RIGHT}>{a.bids}</TableCell><TableCell className={RIGHT}>{a.participants}</TableCell><TableCell className={RIGHT}>{a.buyers}</TableCell>
          </TableRow>)}</TableBody>
        </Table>}
        <Pager {...auctionsPage.pager} label="Leilão por leilão"/>
      </Surface></Reveal>
    </div>}

    {group === "financeiro" && <div role="tabpanel" aria-label="Financeiro" className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Tiles>
        <Stat icon={Banknote} label="Total arrematado" count={totals.total_cents} format={formatMoney} note={`${totals.auctions} ${totals.auctions === 1 ? "leilão finalizado" : "leilões finalizados"}`}/>
        <Stat icon={CircleDollarSign} delay={0.05} label="Recebido" count={totals.paid_cents} format={formatMoney} note={`${percent(totals.paid_cents, totals.total_cents)} do total arrematado`}/>
        <Stat icon={Wallet} delay={0.1} label="A receber" count={totals.pending_cents} format={formatMoney} note="Arremates ainda sem pagamento confirmado"/>
        {totals.sold ? <Stat icon={Tag} delay={0.15} label="Valor médio por carta" count={Math.round(totals.total_cents / totals.sold)} format={formatMoney} note={overBase === null ? undefined : `${overBase > 0 ? "+" : ""}${overBase}% sobre o valor de referência`}/>
          : <Stat icon={Tag} delay={0.15} label="Valor médio por carta" value="—"/>}
      </Tiles>
      <Reveal delay={0.1}><Surface title="Arrecadação por mês" note="Pelo mês de encerramento do leilão, nos últimos 12 meses com leilões.">
        <ChartContainer config={chartConfig} className="aspect-auto h-64 w-full">
          <BarChart data={chart} margin={{ top: 8, right: 8, left: 8, bottom: 0 }} accessibilityLayer>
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
            <Bar dataKey="total" fill="var(--color-total)" radius={[4, 4, 0, 0]} maxBarSize={28}/>
          </BarChart>
        </ChartContainer>
        <details className="group mt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-primary">Ver os números em tabela</summary>
          <div className="mt-3 overflow-hidden rounded-xl border">
            <Table>
              <TableHeader><TableRow><TableHead>Mês</TableHead><TableHead className="text-right">Leilões</TableHead><TableHead className="text-right">Cartas arrematadas</TableHead><TableHead className="text-right">Arrecadado</TableHead></TableRow></TableHeader>
              <TableBody>{months.map(m => <TableRow key={m.month}><TableCell>{monthLabel(m.month)}</TableCell><TableCell className={RIGHT}>{m.auctions}</TableCell><TableCell className={RIGHT}>{m.sold}</TableCell><TableCell className={RIGHT}>{formatMoney(m.total_cents)}</TableCell></TableRow>)}</TableBody>
            </Table>
          </div>
        </details>
      </Surface></Reveal>
      <Reveal delay={0.15}><Surface flush title="Valores por leilão" note="O que cada leilão arrecadou, comparado com o valor de referência das cartas vendidas.">
        {data.auctions.length === 0 ? <Empty>Nenhum leilão finalizado ainda.</Empty> : <Table>
          <TableHeader><TableRow>
            <TableHead>Leilão</TableHead><TableHead className="text-right">Valor de referência</TableHead><TableHead className="text-right">Valor arrematado</TableHead>
            <TableHead className="text-right">Sobre a referência</TableHead><TableHead className="text-right">Média por carta</TableHead>
          </TableRow></TableHeader>
          <TableBody>{moneyPage.rows.map(a => <TableRow key={a.id}>
            {auctionCell(a)}
            <TableCell className={`${RIGHT} text-muted-foreground`}>{a.base_cents ? formatMoney(a.base_cents) : "—"}</TableCell>
            <TableCell className={`${RIGHT} font-semibold`}>{a.total_cents ? formatMoney(a.total_cents) : "—"}</TableCell>
            <TableCell className={RIGHT}><Versus amount={a.total_cents} base={a.base_cents}/></TableCell>
            <TableCell className={RIGHT}>{a.sold ? formatMoney(Math.round(a.total_cents / a.sold)) : "—"}</TableCell>
          </TableRow>)}</TableBody>
        </Table>}
        <Pager {...moneyPage.pager} label="Valores por leilão"/>
      </Surface></Reveal>
    </div>}

    {group === "cartas" && <div role="tabpanel" aria-label="Cartas" className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Tiles>
        <Stat icon={Layers} label="Cartas publicadas" count={totals.published} format={num} note={`Em ${totals.auctions} ${totals.auctions === 1 ? "leilão finalizado" : "leilões finalizados"}`}/>
        <Stat icon={Trophy} delay={0.05} label="Cartas arrematadas" count={totals.sold} format={num} note={`${percent(totals.sold, totals.published)} das publicadas`}/>
        <Stat icon={Gavel} delay={0.1} label="Lances" count={totals.bids} format={num} note={totals.published ? `${decimal(totals.bids / totals.published)} por carta publicada` : undefined}/>
        <Stat icon={Vault} delay={0.15} label="No cofre" count={totals.vault_cards} format={num} note={`${num(totals.shipped_cards)} ${totals.shipped_cards === 1 ? "carta já enviada" : "cartas já enviadas"}`}/>
      </Tiles>
      <Reveal delay={0.1} className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
        <Breakdown title="Por tipo de carta" note="Parte do total arrecadado." rows={data.kinds.map(k => ({ ...k, key: k.kind, label: KIND_NAMES[k.kind] ?? k.kind }))}/>
        <Breakdown title="Por idioma" note="Parte do total arrecadado." rows={data.languages.map(l => ({ ...l, key: l.language, label: LANGUAGE_NAMES[l.language] ?? l.language }))}/>
      </Reveal>
      <Reveal delay={0.15} className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
        <Surface flush title="Maiores arremates" note="As cartas vendidas pelos maiores valores e quanto ficaram acima ou abaixo do valor de referência.">
          {data.top.length === 0 ? <Empty>Nenhuma carta arrematada ainda.</Empty> : <Table>
            <TableHeader><TableRow><TableHead>Carta</TableHead><TableHead>Comprador</TableHead><TableHead className="text-right">Arremate</TableHead></TableRow></TableHeader>
            <TableBody>{topPage.rows.map(c => <TableRow key={c.id}>
              <TableCell className="min-w-52 whitespace-normal"><CardName name={c.name} number={c.number} state={c.state}/><Open href={`/equipe/leiloes/${c.auction_id}`} sample={sample} className="block text-xs text-muted-foreground">{c.auction_name}</Open></TableCell>
              <TableCell className="whitespace-normal">{c.buyer ?? "—"}</TableCell>
              <TableCell className={RIGHT}><span className="font-semibold">{formatMoney(c.amount_cents)}</span>{c.base_cents ? <span className="block text-xs"><Versus amount={c.amount_cents} base={c.base_cents}/> <span className="text-muted-foreground">da referência</span></span> : null}</TableCell>
            </TableRow>)}</TableBody>
          </Table>}
          <Pager {...topPage.pager} label="Maiores arremates"/>
        </Surface>
        <Surface flush title="Cartas mais disputadas" note="Pela quantidade de lances válidos.">
          {data.disputed.length === 0 ? <Empty>Nenhum lance registrado ainda.</Empty> : <Table>
            <TableHeader><TableRow><TableHead>Carta</TableHead><TableHead className="text-right">Lances</TableHead><TableHead className="text-right">Pessoas</TableHead><TableHead className="text-right">Arremate</TableHead></TableRow></TableHeader>
            <TableBody>{disputedPage.rows.map(c => <TableRow key={c.id}>
              <TableCell className="whitespace-normal"><CardName name={c.name} number={c.number}/><Open href={`/equipe/leiloes/${c.auction_id}`} sample={sample} className="block text-xs text-muted-foreground">{c.auction_name}</Open></TableCell>
              <TableCell className={RIGHT}>{c.bids}</TableCell><TableCell className={RIGHT}>{c.bidders}</TableCell>
              <TableCell className={`${RIGHT} font-semibold`}>{c.amount_cents ? formatMoney(c.amount_cents) : "—"}</TableCell>
            </TableRow>)}</TableBody>
          </Table>}
          <Pager {...disputedPage.pager} label="Cartas mais disputadas"/>
        </Surface>
      </Reveal>
    </div>}

    {group === "clientes" && <div role="tabpanel" aria-label="Clientes" className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Tiles>
        <Stat icon={Users} label="Pessoas que participaram" count={totals.participants} format={num} note="Deram ao menos um lance válido"/>
        <Stat icon={UserCheck} delay={0.05} label="Compradores" count={totals.buyers} format={num} note={`${percent(totals.buyers, totals.participants)} de quem participou`}/>
        {totals.buyers ? <Stat icon={ShoppingBag} delay={0.1} label="Gasto médio por comprador" count={Math.round(totals.total_cents / totals.buyers)} format={formatMoney} note={`${decimal(totals.sold / totals.buyers)} cartas por comprador`}/>
          : <Stat icon={ShoppingBag} delay={0.1} label="Gasto médio por comprador" value="—"/>}
        <Stat icon={Gavel} delay={0.15} label="Lances por participante" value={totals.participants ? decimal(totals.bids / totals.participants) : "—"} note={`${num(totals.bids)} lances no total`}/>
      </Tiles>
      <Reveal delay={0.1}><Surface flush title="Quem mais arrematou" note="Clientes com perfil, pelo total arrematado em todos os leilões."
        actions={<Link href="/equipe/clientes" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">Ver todos os clientes <ArrowRight className="size-4"/></Link>}>
        {data.buyers.length === 0 ? <Empty>Ainda ninguém arrematou uma carta.</Empty> : <Table>
          <TableHeader><TableRow><TableHead>Cliente</TableHead><TableHead className="text-right">Leilões com arremate</TableHead><TableHead className="text-right">Cartas</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">Parte do total</TableHead></TableRow></TableHeader>
          <TableBody>{buyersPage.rows.map((b, i) => <TableRow key={sample ? i : b.id}>
            <TableCell className="whitespace-normal"><Link href={`/equipe/clientes/${b.id}`} className="flex items-center gap-2.5 font-medium hover:text-primary"><Avatar name={personText(b)} className="size-7 text-[11px]"/>{personText(b)}</Link></TableCell>
            <TableCell className={RIGHT}>{b.auctions}</TableCell><TableCell className={RIGHT}>{b.cards}</TableCell>
            <TableCell className={`${RIGHT} font-semibold`}>{formatMoney(b.total_cents)}</TableCell><TableCell className={`${RIGHT} text-muted-foreground`}>{percent(b.total_cents, totals.total_cents)}</TableCell>
          </TableRow>)}</TableBody>
        </Table>}
        <Pager {...buyersPage.pager} label="Quem mais arrematou"/>
      </Surface></Reveal>
    </div>}

    {group === "donos" && <div role="tabpanel" aria-label="Donos das cartas" className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Tiles>
        <Stat icon={Handshake} label="Donos com cartas" count={named.length} format={num} note={ownerless ? `${num(ownerless.cards)} ${ownerless.cards === 1 ? "carta publicada" : "cartas publicadas"} sem dono informado` : "Todas as cartas têm dono informado"}/>
        <Stat icon={Banknote} delay={0.05} label="Vendido em cartas com dono" count={owned.total} format={formatMoney} note={`${num(owned.sold)} ${owned.sold === 1 ? "carta arrematada" : "cartas arrematadas"} · ${percent(owned.total, totals.total_cents)} do total`}/>
        <Stat icon={Percent} delay={0.1} label="Comissão da loja" count={owned.commission} format={formatMoney} note={owned.total ? `${decimal(owned.commission / owned.total * 100)}% do vendido em cartas com dono` : undefined}/>
        <Stat icon={HandCoins} delay={0.15} label="Parte dos donos" count={owned.payout} format={formatMoney} note="Vendido menos a comissão da loja"/>
      </Tiles>
      <Reveal delay={0.1}><Surface flush title="Vendas por dono" note="A comissão é a de cada carta, sobre o valor do arremate. O dono é escolhido no cadastro da carta, no leilão.">
        {named.length === 0 ? <Empty>Nenhuma carta com dono informado ainda. O dono e a comissão são escolhidos ao cadastrar cada carta do leilão.</Empty> : <Table>
          <TableHeader><TableRow>
            <TableHead>Dono</TableHead><TableHead className="text-right">Cartas vendidas</TableHead><TableHead className="text-right">Total vendido</TableHead><TableHead className="text-right">Parte do total</TableHead>
            <TableHead className="text-right">Já pago pelos compradores</TableHead><TableHead className="text-right">Comissão da loja</TableHead><TableHead className="text-right">Parte do dono</TableHead>
          </TableRow></TableHeader>
          <TableBody>{data.owners.map(o => <TableRow key={o.id ?? "none"}>
            <TableCell className="whitespace-normal">{o.id ? <span className="font-semibold">{o.name}</span> : <span className="text-muted-foreground">Sem dono informado</span>}</TableCell>
            <TableCell className={RIGHT}>{o.sold} <span className="text-muted-foreground">de {o.cards} ({percent(o.sold, o.cards)})</span></TableCell>
            <TableCell className={`${RIGHT} font-semibold`}>{o.total_cents ? formatMoney(o.total_cents) : "—"}</TableCell>
            <TableCell className={`${RIGHT} text-muted-foreground`}>{percent(o.total_cents, totals.total_cents)}</TableCell>
            <TableCell className={RIGHT}>{o.total_cents ? <>{formatMoney(o.paid_cents)} <span className="text-muted-foreground">({percent(o.paid_cents, o.total_cents)})</span></> : "—"}</TableCell>
            <TableCell className={RIGHT}>{o.id && o.total_cents ? formatMoney(o.commission_cents) : "—"}</TableCell>
            <TableCell className={`${RIGHT} font-semibold`}>{o.id && o.total_cents ? formatMoney(o.payout_cents) : "—"}</TableCell>
          </TableRow>)}</TableBody>
        </Table>}
      </Surface></Reveal>
    </div>}
  </Page>;
}
