"use client";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartColumn } from "lucide-react";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cardLabel, formatMoney } from "@/lib/auction";
import { formatDateTime } from "@/lib/time";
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

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return <div className="rounded-xl border bg-card p-4"><p className="text-xs font-semibold text-muted-foreground">{label}</p><p className="font-[family-name:Outfit] text-2xl font-semibold tabular-nums">{value}</p>{note && <p className="text-xs text-muted-foreground">{note}</p>}</div>;
}
function Panel({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return <section className="overflow-hidden rounded-xl border bg-card" aria-label={title}>
    <header className="border-b px-4 py-3"><h2 className="text-base font-semibold">{title}</h2>{note && <p className="text-xs text-muted-foreground">{note}</p>}</header>
    {children}
  </section>;
}

export default function Overview() {
  const { data, error } = useLoad<Data>("/api/staff/overview");
  if (!data) return <main className="staff-shell"><h1>Visão geral</h1>{error ? <ErrorBox>{error}</ErrorBox> : <Loading/>}</main>;
  const { totals, months, disputed, buyers, recent } = data;
  if (!totals.auctions) return <main className="staff-shell"><h1>Visão geral</h1><Empty className="mt-6 border border-dashed">
    <EmptyHeader><EmptyMedia variant="icon"><ChartColumn/></EmptyMedia><EmptyTitle>Ainda não há leilões finalizados</EmptyTitle><EmptyDescription>Os números aparecem aqui depois que o primeiro leilão for encerrado.</EmptyDescription></EmptyHeader>
  </Empty></main>;
  const chart = months.map(m => ({ ...m, label: monthLabel(m.month), total: m.total_cents / 100 }));
  return <main className="staff-shell grid gap-6">
    <div><h1>Visão geral</h1><p className="text-sm text-muted-foreground">Números de todos os leilões finalizados, já com as correções feitas pela equipe.</p></div>
    <ErrorBox>{error}</ErrorBox>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Stat label="Total arrecadado" value={formatMoney(totals.total_cents)} note={`${totals.auctions} ${totals.auctions === 1 ? "leilão finalizado" : "leilões finalizados"}`}/>
      <Stat label="Valor médio por carta" value={totals.sold ? formatMoney(Math.round(totals.total_cents / totals.sold)) : "—"}/>
      <Stat label="Cartas arrematadas" value={String(totals.sold)} note={totals.published ? `${Math.round(totals.sold / totals.published * 100)}% das ${totals.published} publicadas` : undefined}/>
      <Stat label="Compradores" value={String(totals.buyers)} note="Pessoas com pelo menos um arremate"/>
    </div>

    <Panel title="Arrecadação por mês" note="Pelo mês de encerramento do leilão, nos últimos 12 meses com leilões.">
      <div className="p-4">
        <ChartContainer config={chartConfig} className="aspect-auto h-64 w-full">
          <BarChart data={chart} margin={{ top: 8, right: 8, left: 8, bottom: 0 }} accessibilityLayer>
            <CartesianGrid vertical={false} strokeDasharray="3 3"/>
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8}/>
            <YAxis tickLine={false} axisLine={false} width={72} tickFormatter={(value: number) => `R$ ${value.toLocaleString("pt-BR", { notation: "compact" })}`}/>
            <ChartTooltip cursor={{ fill: "var(--muted)" }} content={({ active, payload }) => {
              const month = active ? payload?.[0]?.payload as (Month & { label: string }) | undefined : undefined;
              return month ? <div className="rounded-lg border bg-white px-3 py-2 text-xs shadow-md">
                <p className="font-semibold">{month.label}</p><p className="text-sm font-semibold tabular-nums">{formatMoney(month.total_cents)}</p>
                <p className="text-muted-foreground">{month.sold} {month.sold === 1 ? "carta" : "cartas"} em {month.auctions} {month.auctions === 1 ? "leilão" : "leilões"}</p>
              </div> : null;
            }}/>
            <Bar dataKey="total" fill="var(--color-total)" radius={[4, 4, 0, 0]} maxBarSize={24}/>
          </BarChart>
        </ChartContainer>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-primary">Ver os números em tabela</summary>
          <Table className="mt-2">
            <TableHeader><TableRow><TableHead>Mês</TableHead><TableHead className="text-right">Leilões</TableHead><TableHead className="text-right">Cartas arrematadas</TableHead><TableHead className="text-right">Arrecadado</TableHead></TableRow></TableHeader>
            <TableBody>{months.map(m => <TableRow key={m.month}><TableCell>{monthLabel(m.month)}</TableCell><TableCell className="text-right tabular-nums">{m.auctions}</TableCell><TableCell className="text-right tabular-nums">{m.sold}</TableCell><TableCell className="text-right tabular-nums">{formatMoney(m.total_cents)}</TableCell></TableRow>)}</TableBody>
          </Table>
        </details>
      </div>
    </Panel>

    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Panel title="Cartas mais disputadas" note="Pela quantidade de lances válidos.">
        {disputed.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">Nenhum lance registrado ainda.</p> : <Table>
          <TableHeader><TableRow><TableHead>Carta</TableHead><TableHead className="text-right">Lances</TableHead><TableHead className="text-right">Pessoas</TableHead><TableHead className="text-right">Arremate</TableHead></TableRow></TableHeader>
          <TableBody>{disputed.map(c => <TableRow key={c.id}>
            <TableCell className="whitespace-normal">{cardLabel(c)}<Link href={`/equipe/leiloes/${c.auction_id}`} className="block text-xs text-primary hover:underline">{c.auction_name}</Link></TableCell>
            <TableCell className="text-right tabular-nums">{c.bids}</TableCell><TableCell className="text-right tabular-nums">{c.bidders}</TableCell>
            <TableCell className="text-right tabular-nums">{c.amount_cents ? formatMoney(c.amount_cents) : "—"}</TableCell>
          </TableRow>)}</TableBody>
        </Table>}
      </Panel>
      <Panel title="Compradores recorrentes" note="Quem arrematou em mais de um leilão.">
        {buyers.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">Ainda ninguém arrematou em mais de um leilão.</p> : <Table>
          <TableHeader><TableRow><TableHead>Cliente</TableHead><TableHead className="text-right">Leilões</TableHead><TableHead className="text-right">Cartas</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
          <TableBody>{buyers.map(b => <TableRow key={b.id}>
            <TableCell className="whitespace-normal"><Link href={`/equipe/clientes/${b.id}`} className="font-medium text-primary hover:underline">{personText(b)}</Link></TableCell>
            <TableCell className="text-right tabular-nums">{b.auctions}</TableCell><TableCell className="text-right tabular-nums">{b.cards}</TableCell><TableCell className="text-right tabular-nums">{formatMoney(b.total_cents)}</TableCell>
          </TableRow>)}</TableBody>
        </Table>}
      </Panel>
    </div>

    <Panel title="Últimos leilões finalizados">
      <Table>
        <TableHeader><TableRow><TableHead>Leilão</TableHead><TableHead>Encerrado em</TableHead><TableHead className="text-right">Arrematadas</TableHead><TableHead className="text-right">Arrecadado</TableHead></TableRow></TableHeader>
        <TableBody>{recent.map(a => <TableRow key={a.id}>
          <TableCell className="whitespace-normal"><Link href={`/equipe/leiloes/${a.id}`} className="font-medium text-primary hover:underline">{a.name}</Link></TableCell>
          <TableCell className="whitespace-nowrap">{a.ends_at ? formatDateTime(a.ends_at) : "—"}</TableCell>
          <TableCell className="text-right tabular-nums">{a.sold} de {a.cards}</TableCell><TableCell className="text-right tabular-nums">{a.total_cents ? formatMoney(a.total_cents) : "—"}</TableCell>
        </TableRow>)}</TableBody>
      </Table>
    </Panel>
  </main>;
}
