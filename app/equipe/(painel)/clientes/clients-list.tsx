"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Medal, Search, TriangleAlert, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoney } from "@/lib/auction";
import type { ClientList, ClientRow, ClientSort, ClientTier } from "@/lib/reports";
import { TIME_ZONE } from "@/lib/time";
import { Avatar, EmptyState, Page, PageHeader, Reveal, SampleNotice, SampleSwitch, Surface } from "../panel-kit";
import { Badge, ErrorBox, Loading, Pick, phoneText, useLoad } from "../panel-ui";

export const BlockedBadge = () => <Badge tone="bad">Bloqueado</Badge>;

const ALL = "todas";
const day = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, day: "2-digit", month: "2-digit", year: "2-digit" });
const dayTime = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, dateStyle: "short", timeStyle: "short" });
const PICK = "data-[size=default]:h-10";
const SORTS: readonly (readonly [ClientSort, string])[] = [["rank", "Rank"], ["total", "Total arrematado"], ["cards", "Cartas arrematadas"], ["vote", "Último voto"]];
const STATES: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso",
  MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins",
};
const TIERS: Record<ClientTier, { label: string; className: string }> = {
  ouro: { label: "Ouro", className: "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300" },
  prata: { label: "Prata", className: "border-slate-400/50 bg-slate-400/15 text-slate-700 dark:text-slate-300" },
  bronze: { label: "Bronze", className: "border-orange-700/30 bg-orange-700/10 text-orange-800 dark:text-orange-300" },
  atencao: { label: "Atenção", className: "border-red-500/30 bg-red-500/12 text-red-800 dark:text-red-300" },
};
/** Level of the client in the ranking: the label carries the meaning, the color only repeats it. */
function Tier({ tier }: { tier: ClientTier }) {
  const { label, className } = TIERS[tier], Icon = tier === "atencao" ? TriangleAlert : Medal;
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${className}`}><Icon className="size-3" aria-hidden="true"/>{label}</span>;
}
/** Place, level and score, with the points behind the score one hover away. */
function Rank({ client: c }: { client: ClientRow }) {
  if (c.score === null || !c.tier || !c.points) return <span className="text-xs text-muted-foreground">Sem arremates</span>;
  return <span className="flex items-center gap-1.5" title={`Arremates ${c.points.volume}/40 · Pagamentos ${c.points.paid}/30 · Pontualidade ${c.points.punctual}/30`}>
    <span className="panel-display w-7 text-base font-semibold tabular-nums">{c.position}º</span>
    <span className="grid justify-items-start gap-0.5"><Tier tier={c.tier}/><span className="text-xs text-muted-foreground tabular-nums">{c.score} pontos</span></span>
  </span>;
}

export default function ClientsList() {
  const [text, setText] = useState(""), [query, setQuery] = useState(""), [forced, setForced] = useState(false);
  const [state, setState] = useState(ALL), [pending, setPending] = useState(false), [sort, setSort] = useState<ClientSort>("rank");
  // The filters run on the server (over all participants, not only the ones on screen); the search, a moment after typing stops.
  useEffect(() => { const timer = setTimeout(() => setQuery(text.trim()), 300); return () => clearTimeout(timer); }, [text]);
  const params = new URLSearchParams();
  if (forced) params.set("sample", "1");
  if (query) params.set("q", query);
  if (state !== ALL) params.set("uf", state);
  if (pending) params.set("pendentes", "1");
  if (sort !== "rank") params.set("ordem", sort);
  const { data, error } = useLoad<ClientList>(`/api/staff/clients${params.size ? `?${params}` : ""}`);
  const sample = Boolean(data?.sample), filtered = Boolean(query) || state !== ALL || pending;
  const clear = () => { setText(""); setQuery(""); setState(ALL); setPending(false); };
  const regions: (readonly [string, string])[] = [[ALL, "Todas as regiões"], ...(data?.regions ?? []).map(r => [r.state, `${STATES[r.state] ?? r.state} (${r.clients})`] as const)];
  // A state chosen before the data changed (example data on or off) may no longer be on the list.
  if (state !== ALL && !regions.some(r => r[0] === state)) regions.push([state, STATES[state] ?? state]);
  return <Page>
    <PageHeader title="Clientes" description="Quem participa dos grupos, com os dados de envio, o financeiro e o cofre de cada um. O perfil é criado no primeiro voto ou quando a pessoa se cadastra no site.">
      <SampleSwitch on={forced} onChange={setForced} hidden={sample && !forced}/>
    </PageHeader>
    <ErrorBox>{error}</ErrorBox>
    {sample && <SampleNotice>{forced ? "Estes clientes são inventados, só para avaliar a tela. Todas as linhas abrem o mesmo cliente de exemplo."
      : "Ninguém votou nem se cadastrou ainda: os clientes abaixo são inventados, para mostrar como a tela fica. Eles somem sozinhos quando o primeiro cliente aparecer."}</SampleNotice>}

    <Reveal delay={0.05} className="flex flex-wrap items-end gap-x-4 gap-y-3">
      <div className="grid w-full gap-1.5 sm:w-72">
        <label htmlFor="client-search" className="text-xs font-semibold text-muted-foreground">Buscar</label>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"/>
          <Input id="client-search" value={text} onChange={e => setText(e.target.value)} placeholder="Nome, telefone ou e-mail" className="h-10 pl-9" autoComplete="off"/>
        </div>
      </div>
      <div className="grid w-full gap-1.5 sm:w-56">
        <label htmlFor="client-region" className="text-xs font-semibold text-muted-foreground">Região</label>
        <Pick id="client-region" value={state} onChange={setState} options={regions} className={PICK}/>
      </div>
      <div className="grid w-full gap-1.5 sm:w-52">
        <label htmlFor="client-sort" className="text-xs font-semibold text-muted-foreground">Ordenar por</label>
        <Pick id="client-sort" value={sort} onChange={value => setSort(value as ClientSort)} options={SORTS} className={PICK}/>
      </div>
      <label className="flex h-10 cursor-pointer items-center gap-2.5 text-sm font-medium"><Switch checked={pending} onCheckedChange={setPending}/> Só com pendências</label>
      {filtered && <Button variant="ghost" className="h-10" onClick={clear}><X/> Limpar filtros</Button>}
    </Reveal>

    {!data ? (!error && <Loading/>) : data.clients.length === 0
      ? <EmptyState icon={Users} title={filtered ? "Ninguém encontrado" : "Nenhum cliente ainda"} description={filtered ? "Nenhum cliente combina com a busca e os filtros escolhidos." : "Os clientes aparecem aqui quando votam em uma enquete ou se cadastram no site."}>
        {filtered && <Button variant="outline" onClick={clear}>Limpar filtros</Button>}
      </EmptyState>
      : <Reveal delay={0.1}><Surface flush aria-label="Lista de clientes">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-b px-5 py-3 text-sm">
          <p className="font-semibold tabular-nums" aria-live="polite">{data.total} {data.total === 1 ? "cliente" : "clientes"}{filtered && " com estes filtros"}</p>
          <details className="max-w-2xl text-muted-foreground">
            <summary className="cursor-pointer font-semibold text-primary">Como o rank é calculado</summary>
            <p className="mt-2 leading-relaxed">Cada cliente que já arrematou soma até 100 pontos: até 40 pelo total arrematado (a posição entre os compradores), até 30 pela parte do valor já paga e até 30 pelos arremates pagos dentro do prazo do leilão.
              Com 80 pontos ou mais o nível é Ouro; com 60, Prata; com 40, Bronze; abaixo disso, Atenção. Passe o mouse sobre o rank para ver os pontos de cada parte.</p>
          </details>
        </div>
        <Table>
          <TableHeader><TableRow>
            <TableHead>Rank</TableHead><TableHead>Cliente</TableHead><TableHead>Região</TableHead><TableHead className="text-right">Cartas</TableHead>
            <TableHead className="text-right">Total</TableHead><TableHead className="text-right">Pendente</TableHead><TableHead className="text-right">No prazo</TableHead>
            <TableHead className="text-right">Cofre</TableHead><TableHead className="text-right">Último voto</TableHead>
          </TableRow></TableHeader>
          <TableBody>{data.clients.map((c, i) => <TableRow key={sample ? i : c.id}>
            <TableCell><Rank client={c}/></TableCell>
            <TableCell className="max-w-72 min-w-48 whitespace-normal">
              <span className="flex items-center gap-3"><Avatar name={c.name}/>
                <span className="grid min-w-0 gap-0.5">
                  <span className="flex flex-wrap items-center gap-2"><Link href={`/equipe/clientes/${c.id}`} className="font-semibold hover:text-primary">{c.name || "Sem nome"}</Link>{c.status === "blocked" && <BlockedBadge/>}</span>
                  <span className="text-xs text-muted-foreground">{phoneText(c.phone) || "Sem WhatsApp confirmado"}</span>
                  {c.email && <span className="text-xs break-all text-muted-foreground">{c.email}</span>}
                </span>
              </span>
            </TableCell>
            <TableCell title={c.state ? STATES[c.state] : undefined}>{c.state ? <>{c.city && <span>{c.city} </span>}<span className={c.city ? "text-xs font-semibold text-muted-foreground" : ""}>{c.city ? c.state : STATES[c.state] ?? c.state}</span></> : <span className="text-muted-foreground">Sem endereço</span>}</TableCell>
            <TableCell className="text-right tabular-nums">{c.awards}{c.auctions > 0 && <span className="block text-xs text-muted-foreground">em {c.auctions} {c.auctions === 1 ? "leilão" : "leilões"}</span>}</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">{c.total_cents ? formatMoney(c.total_cents) : "—"}</TableCell>
            <TableCell className="text-right tabular-nums">{c.pending_cents ? <Badge tone="live" pulse={false}>{formatMoney(c.pending_cents)}</Badge> : <span className="text-muted-foreground">Em dia</span>}</TableCell>
            <TableCell className="text-right tabular-nums">{c.on_time + c.late === 0 ? <span className="text-muted-foreground">—</span>
              : <>{c.on_time} de {c.on_time + c.late}{c.late > 0 && <span className="block text-xs text-red-700 dark:text-red-400">{c.late} fora do prazo</span>}</>}</TableCell>
            <TableCell className="text-right tabular-nums">{c.vault_cards || <span className="text-muted-foreground">—</span>}</TableCell>
            <TableCell className="text-right whitespace-nowrap text-muted-foreground tabular-nums" title={c.last_vote_at ? dayTime.format(c.last_vote_at) : undefined}>{c.last_vote_at ? day.format(c.last_vote_at) : "Nunca"}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
        {data.total > data.clients.length && <p className="border-t p-3 text-center text-xs text-muted-foreground">Mostrando os {data.clients.length} primeiros de {data.total}. Use a busca ou os filtros para encontrar os demais.</p>}
      </Surface></Reveal>}
  </Page>;
}
