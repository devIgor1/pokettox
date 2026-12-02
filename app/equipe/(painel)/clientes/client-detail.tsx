"use client";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Ban, Banknote, Gavel, Layers, Save, UserCheck, Vote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { cardLabel, cardState, formatMoney } from "@/lib/auction";
import { formatDateTime } from "@/lib/time";
import { Fact, Notice, Page, PageHeader, Reveal, Stat, Surface } from "../panel-kit";
import { Confirm, ErrorBox, Field, Loading, api, errorText, phoneText, useLoad } from "../panel-ui";
import { BlockedBadge } from "./clients-list";

type Award = { id: string; amount_cents: number; source: string; auction_id: string; auction_name: string; ends_at: number | null; name: string; number: string | null; kind: string; condition: string | null; grader: string | null; grade: string | null };
type Data = {
  client: { id: string; name: string | null; phone: string | null; pending_phone: string | null; email: string | null; status: string; notes: string | null; created_at: number };
  awards: Award[]; activity: { votes: number; auctions: number; last_vote_at: number | null };
};
const BACK = { href: "/equipe/clientes", label: "Voltar aos clientes" };

function Notes({ id, initial, onSaved }: { id: string; initial: string; onSaved: () => void }) {
  const [notes, setNotes] = useState(initial), [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { await api(`/api/staff/clients/${id}`, "POST", { notes }); toast.success("Observações salvas."); onSaved(); }
    catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  }
  return <Surface aria-label="Observações" bodyClassName="grid gap-3">
    <Field label="Observações da equipe" htmlFor="client-notes" hint="Só a equipe vê. Ex.: combinados de pagamento, pendências, preferências de envio.">
      <Textarea id="client-notes" value={notes} onChange={e => setNotes(e.target.value)} maxLength={2000} rows={4}/>
    </Field>
    <Button variant="outline" className="justify-self-start" disabled={busy || notes === initial} onClick={save}><Save/> {busy ? "Salvando…" : "Salvar observações"}</Button>
  </Surface>;
}

export default function ClientDetail({ id }: { id: string }) {
  const { data, error, reload } = useLoad<Data>(`/api/staff/clients/${id}`);
  const [ask, setAsk] = useState(false), [busy, setBusy] = useState(false);
  if (!data) return <Page><PageHeader title="Cliente" back={BACK}/>{error ? <ErrorBox>{error}</ErrorBox> : <Loading/>}</Page>;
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
    ["Último voto", activity.last_vote_at ? formatDateTime(activity.last_vote_at) : "Nunca votou"],
  ];
  return <Page>
    <PageHeader title={client.name || "Sem nome"} back={BACK} badge={blocked ? <BlockedBadge/> : undefined}>
      {blocked ? <Button variant="outline" disabled={busy} onClick={() => setStatus("active")}><UserCheck/> Desbloquear</Button>
        : <Button variant="destructive" disabled={busy} onClick={() => setAsk(true)}><Ban/> Bloquear</Button>}
    </PageHeader>
    {blocked && <Notice tone="bad" icon={Ban}>Os votos deste cliente continuam sendo registrados, mas não contam para arrematar cartas.</Notice>}
    <ErrorBox>{error}</ErrorBox>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Stat icon={Banknote} label="Total arrematado" count={total} format={formatMoney}/>
      <Stat icon={Layers} delay={0.05} label="Cartas arrematadas" count={awards.length}/>
      <Stat icon={Gavel} delay={0.1} label="Leilões em que votou" count={activity.auctions}/>
      <Stat icon={Vote} delay={0.15} label="Votos registrados" count={activity.votes}/>
    </div>
    <Reveal delay={0.1} className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Surface title="Dados do cliente"><dl className="grid gap-4">{facts.map(([label, value]) => <Fact key={label} label={label}>{value}</Fact>)}</dl></Surface>
      <Notes key={client.notes ?? ""} id={id} initial={client.notes ?? ""} onSaved={reload}/>
    </Reveal>
    <Reveal delay={0.15}><Surface flush title="Cartas arrematadas">
      {awards.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Este cliente ainda não arrematou nenhuma carta.</p> : <Table>
        <TableHeader><TableRow><TableHead>Carta</TableHead><TableHead>Leilão</TableHead><TableHead>Encerrado em</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
        <TableBody>{awards.map(a => <TableRow key={a.id}>
          <TableCell className="whitespace-normal"><span className="font-medium">{cardLabel(a)}</span><span className="text-muted-foreground"> · {cardState(a)}</span>{a.source === "staff" && <span className="block text-xs text-muted-foreground">Registrado ou corrigido pela equipe</span>}</TableCell>
          <TableCell className="whitespace-normal"><Link href={`/equipe/leiloes/${a.auction_id}`} className="font-medium text-primary hover:underline">{a.auction_name}</Link></TableCell>
          <TableCell className="whitespace-nowrap text-muted-foreground">{a.ends_at ? formatDateTime(a.ends_at) : "—"}</TableCell>
          <TableCell className="text-right font-semibold tabular-nums">{formatMoney(a.amount_cents)}</TableCell>
        </TableRow>)}</TableBody>
        <TableFooter><TableRow><TableCell colSpan={3}>{awards.length} {awards.length === 1 ? "carta" : "cartas"}</TableCell><TableCell className="text-right tabular-nums">{formatMoney(total)}</TableCell></TableRow></TableFooter>
      </Table>}
    </Surface></Reveal>
    <Confirm open={ask} onOpenChange={setAsk} destructive title="Bloquear este cliente?" action="Bloquear cliente" onConfirm={() => void setStatus("blocked")}
      description="Os votos dele deixam de contar para arrematar cartas, inclusive nos leilões em andamento. O que ele já arrematou não muda, e o bloqueio pode ser desfeito a qualquer momento."/>
  </Page>;
}
