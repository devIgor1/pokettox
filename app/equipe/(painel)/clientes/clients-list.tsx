"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Search, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoney } from "@/lib/auction";
import type { ClientRow } from "@/lib/reports";
import { formatDateTime } from "@/lib/time";
import { Avatar, EmptyState, Page, PageHeader, Reveal, SampleNotice, SampleSwitch, Surface } from "../panel-kit";
import { Badge, ErrorBox, Loading, phoneText, useLoad } from "../panel-ui";

export const BlockedBadge = () => <Badge tone="bad">Bloqueado</Badge>;

export default function ClientsList() {
  const [text, setText] = useState(""), [query, setQuery] = useState(""), [forced, setForced] = useState(false);
  // The search runs on the server (all participants, not only the ones on screen), a moment after typing stops.
  useEffect(() => { const timer = setTimeout(() => setQuery(text.trim()), 300); return () => clearTimeout(timer); }, [text]);
  const { data, error } = useLoad<{ clients: ClientRow[]; sample: boolean }>(`/api/staff/clients${forced ? "?sample=1" : query ? `?q=${encodeURIComponent(query)}` : ""}`);
  const sample = Boolean(data?.sample);
  return <Page>
    <PageHeader title="Clientes" description="Quem participa dos grupos, com os dados de envio, o financeiro e o cofre de cada um. O perfil é criado no primeiro voto ou quando a pessoa se cadastra no site.">
      <SampleSwitch on={forced} onChange={setForced} hidden={sample && !forced}/>
      <div className="relative w-full sm:w-80">
        <label htmlFor="client-search" className="sr-only">Buscar</label>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"/>
        <Input id="client-search" value={text} onChange={e => setText(e.target.value)} placeholder="Nome, telefone ou e-mail" className="h-10 pl-9" autoComplete="off" disabled={forced}/>
      </div>
    </PageHeader>
    <ErrorBox>{error}</ErrorBox>
    {sample && <SampleNotice>{forced ? "Estes clientes são inventados, só para avaliar a tela. Todas as linhas abrem o mesmo cliente de exemplo."
      : "Ninguém votou nem se cadastrou ainda: os clientes abaixo são inventados, para mostrar como a tela fica. Eles somem sozinhos quando o primeiro cliente aparecer."}</SampleNotice>}
    {!data ? (!error && <Loading/>) : data.clients.length === 0
      ? <EmptyState icon={Users} title={query ? "Ninguém encontrado" : "Nenhum cliente ainda"} description={query ? "Confira o nome, o telefone ou o e-mail digitado." : "Os clientes aparecem aqui quando votam em uma enquete ou se cadastram no site."}/>
      : <Reveal delay={0.05}><Surface flush aria-label="Lista de clientes">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Cliente</TableHead><TableHead>Contato</TableHead><TableHead className="text-right">Cartas arrematadas</TableHead>
            <TableHead className="text-right">Total arrematado</TableHead><TableHead className="text-right">Pendente</TableHead><TableHead className="text-right">No cofre</TableHead><TableHead>Último voto</TableHead>
          </TableRow></TableHeader>
          <TableBody>{data.clients.map((c, i) => <TableRow key={sample ? i : c.id} className="relative">
            <TableCell className="max-w-72 whitespace-normal">
              <span className="flex items-center gap-3"><Avatar name={c.name}/>
                <span className="flex min-w-0 flex-wrap items-center gap-2"><Link href={`/equipe/clientes/${c.id}`} className="font-semibold hover:text-primary">{c.name || "Sem nome"}</Link>{c.status === "blocked" && <BlockedBadge/>}</span>
              </span>
            </TableCell>
            <TableCell className="whitespace-normal">{phoneText(c.phone) || <span className="text-muted-foreground">Sem WhatsApp confirmado</span>}{c.email && <span className="block text-xs text-muted-foreground">{c.email}</span>}</TableCell>
            <TableCell className="text-right tabular-nums">{c.awards}{c.auctions > 0 && <span className="block text-xs text-muted-foreground">em {c.auctions} {c.auctions === 1 ? "leilão" : "leilões"}</span>}</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">{c.total_cents ? formatMoney(c.total_cents) : "—"}</TableCell>
            <TableCell className="text-right tabular-nums">{c.pending_cents ? <Badge tone="live" pulse={false}>{formatMoney(c.pending_cents)}</Badge> : <span className="text-muted-foreground">Em dia</span>}</TableCell>
            <TableCell className="text-right tabular-nums">{c.vault_cards ? `${c.vault_cards} ${c.vault_cards === 1 ? "carta" : "cartas"}` : <span className="text-muted-foreground">—</span>}</TableCell>
            <TableCell className="whitespace-nowrap text-muted-foreground">{c.last_vote_at ? formatDateTime(c.last_vote_at) : "Nunca votou"}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
        {data.clients.length === 300 && <p className="border-t p-3 text-center text-xs text-muted-foreground">Mostrando os 300 primeiros. Use a busca para encontrar os demais.</p>}
      </Surface></Reveal>}
  </Page>;
}
