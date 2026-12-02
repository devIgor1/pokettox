"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Search, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoney } from "@/lib/auction";
import { formatDateTime } from "@/lib/time";
import { Avatar, EmptyState, Page, PageHeader, Reveal, Surface } from "../panel-kit";
import { Badge, ErrorBox, Loading, phoneText, useLoad } from "../panel-ui";

export type ClientRow = { id: string; name: string | null; phone: string | null; email: string | null; status: string; awards: number; auctions: number; total_cents: number; last_vote_at: number | null };
export const BlockedBadge = () => <Badge tone="bad">Bloqueado</Badge>;

export default function ClientsList() {
  const [text, setText] = useState(""), [query, setQuery] = useState("");
  // The search runs on the server (all participants, not only the ones on screen), a moment after typing stops.
  useEffect(() => { const timer = setTimeout(() => setQuery(text.trim()), 300); return () => clearTimeout(timer); }, [text]);
  const { data, error } = useLoad<{ clients: ClientRow[] }>(`/api/staff/clients${query ? `?q=${encodeURIComponent(query)}` : ""}`);
  return <Page>
    <PageHeader title="Clientes" description="Participantes dos grupos, com o que cada um já arrematou. Um perfil é criado no primeiro voto ou quando a pessoa se cadastra no site.">
      <div className="relative w-full sm:w-80">
        <label htmlFor="client-search" className="sr-only">Buscar</label>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"/>
        <Input id="client-search" value={text} onChange={e => setText(e.target.value)} placeholder="Nome, telefone ou e-mail" className="h-10 pl-9" autoComplete="off"/>
      </div>
    </PageHeader>
    <ErrorBox>{error}</ErrorBox>
    {!data ? (!error && <Loading/>) : data.clients.length === 0
      ? <EmptyState icon={Users} title={query ? "Ninguém encontrado" : "Nenhum cliente ainda"} description={query ? "Confira o nome, o telefone ou o e-mail digitado." : "Os clientes aparecem aqui quando votam em uma enquete ou se cadastram no site."}/>
      : <Reveal delay={0.05}><Surface flush aria-label="Lista de clientes">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Cliente</TableHead><TableHead>Contato</TableHead><TableHead className="text-right">Leilões com arremate</TableHead><TableHead className="text-right">Cartas</TableHead>
            <TableHead className="text-right">Total arrematado</TableHead><TableHead>Último voto</TableHead>
          </TableRow></TableHeader>
          <TableBody>{data.clients.map(c => <TableRow key={c.id} className="relative">
            <TableCell className="max-w-72 whitespace-normal">
              <span className="flex items-center gap-3"><Avatar name={c.name}/>
                <span className="flex min-w-0 flex-wrap items-center gap-2"><Link href={`/equipe/clientes/${c.id}`} className="font-semibold hover:text-primary">{c.name || "Sem nome"}</Link>{c.status === "blocked" && <BlockedBadge/>}</span>
              </span>
            </TableCell>
            <TableCell className="whitespace-normal">{phoneText(c.phone) || <span className="text-muted-foreground">Sem WhatsApp confirmado</span>}{c.email && <span className="block text-xs text-muted-foreground">{c.email}</span>}</TableCell>
            <TableCell className="text-right tabular-nums">{c.auctions}</TableCell>
            <TableCell className="text-right tabular-nums">{c.awards}</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">{c.total_cents ? formatMoney(c.total_cents) : "—"}</TableCell>
            <TableCell className="whitespace-nowrap text-muted-foreground">{c.last_vote_at ? formatDateTime(c.last_vote_at) : "Nunca votou"}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
        {data.clients.length === 300 && <p className="border-t p-3 text-center text-xs text-muted-foreground">Mostrando os 300 primeiros. Use a busca para encontrar os demais.</p>}
      </Surface></Reveal>}
  </Page>;
}
