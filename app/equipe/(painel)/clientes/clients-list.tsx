"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Search, Users } from "lucide-react";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoney } from "@/lib/auction";
import { formatDateTime } from "@/lib/time";
import { ErrorBox, Field, Loading, phoneText, useLoad } from "../panel-ui";

export type ClientRow = { id: string; name: string | null; phone: string | null; email: string | null; status: string; awards: number; auctions: number; total_cents: number; last_vote_at: number | null };
export const BlockedBadge = () => <span className="inline-flex rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-red-900">Bloqueado</span>;

export default function ClientsList() {
  const [text, setText] = useState(""), [query, setQuery] = useState("");
  // The search runs on the server (all participants, not only the ones on screen), a moment after typing stops.
  useEffect(() => { const timer = setTimeout(() => setQuery(text.trim()), 300); return () => clearTimeout(timer); }, [text]);
  const { data, error } = useLoad<{ clients: ClientRow[] }>(`/api/staff/clients${query ? `?q=${encodeURIComponent(query)}` : ""}`);
  return <main className="staff-shell">
    <h1>Clientes</h1>
    <p className="text-sm text-muted-foreground">Participantes dos grupos, com o que cada um já arrematou. Um perfil é criado no primeiro voto ou quando a pessoa se cadastra no site.</p>
    <Field label="Buscar" htmlFor="client-search" className="mt-6 max-w-md">
      <div className="relative"><Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"/>
        <Input id="client-search" value={text} onChange={e => setText(e.target.value)} placeholder="Nome, telefone ou e-mail" className="bg-white pl-8" autoComplete="off"/></div>
    </Field>
    <ErrorBox>{error}</ErrorBox>
    {!data ? (!error && <Loading/>) : data.clients.length === 0 ? <Empty className="mt-6 border border-dashed">
      <EmptyHeader><EmptyMedia variant="icon"><Users/></EmptyMedia><EmptyTitle>{query ? "Ninguém encontrado" : "Nenhum cliente ainda"}</EmptyTitle>
        <EmptyDescription>{query ? "Confira o nome, o telefone ou o e-mail digitado." : "Os clientes aparecem aqui quando votam em uma enquete ou se cadastram no site."}</EmptyDescription></EmptyHeader>
    </Empty> : <div className="mt-4 overflow-hidden rounded-xl border bg-card">
      <Table>
        <TableHeader><TableRow>
          <TableHead>Cliente</TableHead><TableHead>Contato</TableHead><TableHead className="text-right">Leilões com arremate</TableHead><TableHead className="text-right">Cartas</TableHead>
          <TableHead className="text-right">Total arrematado</TableHead><TableHead>Último voto</TableHead>
        </TableRow></TableHeader>
        <TableBody>{data.clients.map(c => <TableRow key={c.id}>
          <TableCell className="max-w-64 whitespace-normal"><Link href={`/equipe/clientes/${c.id}`} className="font-semibold hover:underline">{c.name || "Sem nome"}</Link> {c.status === "blocked" && <BlockedBadge/>}</TableCell>
          <TableCell className="whitespace-normal">{phoneText(c.phone) || "Sem WhatsApp confirmado"}{c.email && <span className="block text-xs text-muted-foreground">{c.email}</span>}</TableCell>
          <TableCell className="text-right tabular-nums">{c.auctions}</TableCell>
          <TableCell className="text-right tabular-nums">{c.awards}</TableCell>
          <TableCell className="text-right font-semibold tabular-nums">{c.total_cents ? formatMoney(c.total_cents) : "—"}</TableCell>
          <TableCell className="whitespace-nowrap">{c.last_vote_at ? formatDateTime(c.last_vote_at) : "Nunca votou"}</TableCell>
        </TableRow>)}</TableBody>
      </Table>
      {data.clients.length === 300 && <p className="border-t p-3 text-center text-xs text-muted-foreground">Mostrando os 300 primeiros. Use a busca para encontrar os demais.</p>}
    </div>}
  </main>;
}
