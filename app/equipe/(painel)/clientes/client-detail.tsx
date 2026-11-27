"use client";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Ban, Save, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { cardLabel, cardState, formatMoney } from "@/lib/auction";
import { formatDateTime } from "@/lib/time";
import { Confirm, ErrorBox, Field, Loading, api, errorText, phoneText, useLoad } from "../panel-ui";
import { BlockedBadge } from "./clients-list";

type Award = { id: string; amount_cents: number; source: string; auction_id: string; auction_name: string; ends_at: number | null; name: string; number: string | null; kind: string; condition: string | null; grader: string | null; grade: string | null };
type Data = {
  client: { id: string; name: string | null; phone: string | null; pending_phone: string | null; email: string | null; status: string; notes: string | null; created_at: number };
  awards: Award[]; activity: { votes: number; auctions: number; last_vote_at: number | null };
};

function Notes({ id, initial, onSaved }: { id: string; initial: string; onSaved: () => void }) {
  const [notes, setNotes] = useState(initial), [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { await api(`/api/staff/clients/${id}`, "POST", { notes }); toast.success("Observações salvas."); onSaved(); }
    catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  }
  return <section className="grid gap-3 rounded-xl border bg-card p-5" aria-label="Observações">
    <Field label="Observações da equipe" htmlFor="client-notes" hint="Só a equipe vê. Ex.: combinados de pagamento, pendências, preferências de envio.">
      <Textarea id="client-notes" value={notes} onChange={e => setNotes(e.target.value)} maxLength={2000} rows={4} className="bg-white"/>
    </Field>
    <Button variant="outline" className="justify-self-start" disabled={busy || notes === initial} onClick={save}><Save/> {busy ? "Salvando…" : "Salvar observações"}</Button>
  </section>;
}

export default function ClientDetail({ id }: { id: string }) {
  const { data, error, reload } = useLoad<Data>(`/api/staff/clients/${id}`);
  const [ask, setAsk] = useState(false), [busy, setBusy] = useState(false);
  if (!data) return <main className="staff-shell"><h1>Cliente</h1>{error ? <ErrorBox>{error}</ErrorBox> : <Loading/>}</main>;
  const { client, awards, activity } = data, blocked = client.status === "blocked";
  const total = awards.reduce((sum, a) => sum + a.amount_cents, 0);
  async function setStatus(status: "active" | "blocked") {
    setBusy(true);
    try { await api(`/api/staff/clients/${id}`, "POST", { status }); toast.success(status === "blocked" ? "Cliente bloqueado." : "Cliente desbloqueado."); }
    catch (e) { toast.error(errorText(e)); }
    setBusy(false); void reload();
  }
  const facts: [string, string][] = [
    ["WhatsApp", phoneText(client.phone) || (client.pending_phone ? `${phoneText(client.pending_phone)} (aguardando confirmação)` : "Não confirmado")],
    ["E-mail", client.email ?? "Sem cadastro no site"], ["Perfil criado em", formatDateTime(client.created_at)],
    ["Leilões em que votou", String(activity.auctions)], ["Votos registrados", String(activity.votes)], ["Último voto", activity.last_vote_at ? formatDateTime(activity.last_vote_at) : "Nunca votou"],
  ];
  return <main className="staff-shell grid gap-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Button asChild variant="ghost"><Link href="/equipe/clientes"><ArrowLeft/> Voltar aos clientes</Link></Button>
      {blocked ? <Button variant="outline" disabled={busy} onClick={() => setStatus("active")}><UserCheck/> Desbloquear</Button>
        : <Button variant="destructive" disabled={busy} onClick={() => setAsk(true)}><Ban/> Bloquear</Button>}
    </div>
    <div className="flex flex-wrap items-center gap-3"><h1 className="m-0!">{client.name || "Sem nome"}</h1>{blocked && <BlockedBadge/>}</div>
    {blocked && <p className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-900">Os votos deste cliente continuam sendo registrados, mas não contam para arrematar cartas.</p>}
    <ErrorBox>{error}</ErrorBox>
    <dl className="grid gap-x-6 gap-y-4 rounded-xl border bg-card p-5 sm:grid-cols-2 lg:grid-cols-3">
      {facts.map(([label, value]) => <div key={label}><dt className="text-xs font-semibold text-muted-foreground">{label}</dt><dd className="text-sm font-medium break-words">{value}</dd></div>)}
    </dl>
    <Notes key={client.notes ?? ""} id={id} initial={client.notes ?? ""} onSaved={reload}/>
    <section className="overflow-hidden rounded-xl border bg-card" aria-label="Cartas arrematadas">
      <h2 className="border-b px-4 py-3 text-base font-semibold">Cartas arrematadas</h2>
      {awards.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Este cliente ainda não arrematou nenhuma carta.</p> : <Table>
        <TableHeader><TableRow><TableHead>Carta</TableHead><TableHead>Leilão</TableHead><TableHead>Encerrado em</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
        <TableBody>{awards.map(a => <TableRow key={a.id}>
          <TableCell className="whitespace-normal">{cardLabel(a)}<span className="text-muted-foreground"> · {cardState(a)}</span>{a.source === "staff" && <span className="block text-xs text-muted-foreground">Registrado ou corrigido pela equipe</span>}</TableCell>
          <TableCell className="whitespace-normal"><Link href={`/equipe/leiloes/${a.auction_id}`} className="font-medium text-primary hover:underline">{a.auction_name}</Link></TableCell>
          <TableCell className="whitespace-nowrap">{a.ends_at ? formatDateTime(a.ends_at) : "—"}</TableCell>
          <TableCell className="text-right tabular-nums">{formatMoney(a.amount_cents)}</TableCell>
        </TableRow>)}</TableBody>
        <TableFooter><TableRow><TableCell colSpan={3}>{awards.length} {awards.length === 1 ? "carta" : "cartas"}</TableCell><TableCell className="text-right tabular-nums">{formatMoney(total)}</TableCell></TableRow></TableFooter>
      </Table>}
    </section>
    <Confirm open={ask} onOpenChange={setAsk} destructive title="Bloquear este cliente?" action="Bloquear cliente" onConfirm={() => void setStatus("blocked")}
      description="Os votos dele deixam de contar para arrematar cartas, inclusive nos leilões em andamento. O que ele já arrematou não muda, e o bloqueio pode ser desfeito a qualquer momento."/>
  </main>;
}
