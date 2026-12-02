"use client";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Banknote, ChartColumn, Layers, Tag, Users } from "lucide-react";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cardLabel, formatMoney } from "@/lib/auction";
import { formatDateTime } from "@/lib/time";
import { Avatar, EmptyState, Page, PageHeader, Pager, Reveal, Stat, Surface, usePaged } from "../panel-kit";
import { ErrorBox, Loading, personText, useLoad } from "../panel-ui";

type Month = { month: string; auctions: number; sold: number; total_cents: number };
type Data = {
  totals: { auctions: number; published: number; sold: number; total_cents: number; buyers: number };
  months: Month[];
  disputed: { id: string; name: string; number: string | null; auction_id: string; auction_name: string; bids: number; bidders: number; amount_cents: number | null }[];
  buyers: { id: string; name: string | null; phone: string | null; auctions: number; cards: number; total_cents: number }[];
  recent: { id: string; name: string; ends_at: number | null; cards: number; sold: number; total_cents: number }[];
};
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "2026-11" → "nov/26" */
const monthLabel = (month: string) => `${MONTHS[Number(month.slice(5)) - 1]}/${month.slice(2, 4)}`;
const chartConfig = { total: { label: "Arrecadado", color: "var(--primary)" } } satisfies ChartConfig;
const TITLE = "Visão geral", ABOUT = "Números de todos os leilões finalizados, já com as correções feitas pela equipe.";

export default function Overview() {
  const { data, error } = useLoad<Data>("/api/staff/overview");
  // The three lists arrive whole (up to 100 rows each) and are shown a page at a time.
  const disputedPage = usePaged(data?.disputed ?? []), buyersPage = usePaged(data?.buyers ?? []), recentPage = usePaged(data?.recent ?? []);
  if (!data) return <Page><PageHeader title={TITLE} description={ABOUT}/>{error ? <ErrorBox>{error}</ErrorBox> : <Loading/>}</Page>;
  const { totals, months, disputed, buyers } = data;
  if (!totals.auctions) return <Page><PageHeader title={TITLE} description={ABOUT}/>
    <EmptyState icon={ChartColumn} title="Ainda não há leilões finalizados" description="Os números aparecem aqui depois que o primeiro leilão for encerrado."/>
  </Page>;
  const chart = months.map(m => ({ ...m, label: monthLabel(m.month), total: m.total_cents / 100 }));
  return <Page>
    <PageHeader title={TITLE} description={ABOUT}/>
    <ErrorBox>{error}</ErrorBox>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Stat icon={Banknote} label="Total arrecadado" count={totals.total_cents} format={formatMoney} note={`${totals.auctions} ${totals.auctions === 1 ? "leilão finalizado" : "leilões finalizados"}`}/>
      {totals.sold ? <Stat icon={Tag} delay={0.05} label="Valor médio por carta" count={Math.round(totals.total_cents / totals.sold)} format={formatMoney}/> : <Stat icon={Tag} delay={0.05} label="Valor médio por carta" value="—"/>}
      <Stat icon={Layers} delay={0.1} label="Cartas arrematadas" count={totals.sold} note={totals.published ? `${Math.round(totals.sold / totals.published * 100)}% das ${totals.published} publicadas` : undefined}/>
      <Stat icon={Users} delay={0.15} label="Compradores" count={totals.buyers} note="Pessoas com pelo menos um arremate"/>
    </div>

    <Reveal delay={0.1} className="grid items-start gap-6 lg:grid-cols-3">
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

      <Surface flush title="Últimos leilões finalizados">
        <ul>{recentPage.rows.map(a => <li key={a.id} className="relative flex items-center justify-between gap-3 border-b px-5 py-3 transition-colors last:border-0 hover:bg-muted/50">
          <div className="min-w-0">
            <Link href={`/equipe/leiloes/${a.id}`} className="block truncate text-sm font-semibold after:absolute after:inset-0">{a.name}</Link>
            <p className="text-xs text-muted-foreground">{a.ends_at ? formatDateTime(a.ends_at) : "—"}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-sm font-semibold tabular-nums">{a.total_cents ? formatMoney(a.total_cents) : "—"}</p>
            <p className="text-xs text-muted-foreground tabular-nums">{a.sold} de {a.cards} arrematadas</p>
          </div>
        </li>)}</ul>
        <Pager {...recentPage.pager} label="Últimos leilões finalizados"/>
      </Surface>
    </Reveal>

    <Reveal delay={0.15} className="grid items-start gap-6 lg:grid-cols-2">
      <Surface flush title="Cartas mais disputadas" note="Pela quantidade de lances válidos.">
        {disputed.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Nenhum lance registrado ainda.</p> : <Table>
          <TableHeader><TableRow><TableHead>Carta</TableHead><TableHead className="text-right">Lances</TableHead><TableHead className="text-right">Pessoas</TableHead><TableHead className="text-right">Arremate</TableHead></TableRow></TableHeader>
          <TableBody>{disputedPage.rows.map(c => <TableRow key={c.id}>
            <TableCell className="whitespace-normal"><span className="font-medium">{cardLabel(c)}</span><Link href={`/equipe/leiloes/${c.auction_id}`} className="block text-xs text-primary hover:underline">{c.auction_name}</Link></TableCell>
            <TableCell className="text-right tabular-nums">{c.bids}</TableCell><TableCell className="text-right tabular-nums">{c.bidders}</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">{c.amount_cents ? formatMoney(c.amount_cents) : "—"}</TableCell>
          </TableRow>)}</TableBody>
        </Table>}
        <Pager {...disputedPage.pager} label="Cartas mais disputadas"/>
      </Surface>
      <Surface flush title="Compradores recorrentes" note="Quem arrematou em mais de um leilão.">
        {buyers.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Ainda ninguém arrematou em mais de um leilão.</p> : <Table>
          <TableHeader><TableRow><TableHead>Cliente</TableHead><TableHead className="text-right">Leilões</TableHead><TableHead className="text-right">Cartas</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
          <TableBody>{buyersPage.rows.map(b => <TableRow key={b.id}>
            <TableCell className="whitespace-normal"><Link href={`/equipe/clientes/${b.id}`} className="flex items-center gap-2.5 font-medium hover:text-primary"><Avatar name={personText(b)} className="size-7 text-[11px]"/>{personText(b)}</Link></TableCell>
            <TableCell className="text-right tabular-nums">{b.auctions}</TableCell><TableCell className="text-right tabular-nums">{b.cards}</TableCell><TableCell className="text-right font-semibold tabular-nums">{formatMoney(b.total_cents)}</TableCell>
          </TableRow>)}</TableBody>
        </Table>}
        <Pager {...buyersPage.pager} label="Compradores recorrentes"/>
      </Surface>
    </Reveal>
  </Page>;
}
