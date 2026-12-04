"use client";
// One client: what they owe and paid (Financeiro), what the store keeps for them (Cofre) and where to send it (Dados de envio).
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Ban, Banknote, Check, CircleDollarSign, MapPin, Package, Save, Undo2, UserCheck, Vault, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { cardLabel, cardState, formatMoney } from "@/lib/auction";
import type { ClientData } from "@/lib/reports";
import { formatDateTime } from "@/lib/time";
import type { VaultCard, VaultShipment } from "@/lib/vault";
import { Fact, MediaCard, Notice, Page, PageHeader, Pager, PillTabs, Reveal, SampleNotice, Stat, Surface, usePaged } from "../panel-kit";
import { Badge, Confirm, ErrorBox, Field, Loading, api, errorText, phoneText, useLoad, type Tone } from "../panel-ui";
import { BlockedBadge } from "./clients-list";

const BACK = { href: "/equipe/clientes", label: "Voltar aos clientes" };
type Tab = "financeiro" | "cofre" | "envio";
const sumOf = (cards: VaultCard[]) => cards.reduce((sum, c) => sum + c.amount_cents, 0);
const cards = (n: number) => `${n} ${n === 1 ? "carta" : "cartas"}`;
const cpfText = (cpf: string | null) => cpf?.length === 11 ? `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}` : cpf || "Não informado";
const cepText = (cep: string) => cep.length === 8 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : cep;
const CARD_STATE: Record<VaultCard["state"], [string, Tone]> = { pending: ["Aguardando pagamento", "live"], vault: ["No cofre", "info"], shipping: ["Em envio", "neutral"], shipped: ["Enviada", "good"] };
function shipmentState(s: VaultShipment): [string, Tone] {
  if (s.status === "aguardando_pagamento") return ["Aguardando pagamento do frete", "live"];
  if (s.shipment_status === "issued") return ["Etiqueta emitida", "good"];
  return s.status === "pago_pronto_envio" ? ["Frete pago, em preparação", "info"] : [s.status, "neutral"];
}

function CardCell({ card }: { card: VaultCard }) {
  return <TableCell className="max-w-80 min-w-56 whitespace-normal">
    <span className="font-medium">{cardLabel(card)}</span><span className="text-muted-foreground"> · {cardState(card)}</span>
    <span className="block text-xs text-muted-foreground">{card.auction_id.startsWith("exemplo") ? card.auction_name : <Link href={`/equipe/leiloes/${card.auction_id}`} className="text-primary hover:underline">{card.auction_name}</Link>}
      {card.ends_at ? ` · encerrado em ${formatDateTime(card.ends_at)}` : ""}{card.source === "staff" ? " · registrado pela equipe" : ""}</span>
  </TableCell>;
}

/** What the client owes and what was already received. `pay` confirms or undoes the payment of the given cards. */
function Money({ all, locked, pay }: { all: VaultCard[]; locked: boolean; pay: (ids: string[], paid: boolean) => void }) {
  const pending = all.filter(c => c.state === "pending"), paid = all.filter(c => c.state !== "pending");
  const paidPage = usePaged(paid), [askAll, setAskAll] = useState(false);
  return <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
    <Surface flush title="Pagamentos pendentes" note="Cartas arrematadas que o cliente ainda não pagou. Ao confirmar o pagamento, a carta entra no cofre dele."
      actions={pending.length > 1 ? <Button size="sm" disabled={locked} onClick={() => setAskAll(true)}><Check/> Marcar todas como pagas</Button> : undefined}>
      {pending.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Nenhuma pendência: tudo o que este cliente arrematou está pago.</p> : <Table>
        <TableHeader><TableRow><TableHead>Carta</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="w-0"><span className="sr-only">Ação</span></TableHead></TableRow></TableHeader>
        <TableBody>{pending.map(c => <TableRow key={c.id}>
          <CardCell card={c}/>
          <TableCell className="text-right font-semibold tabular-nums">{formatMoney(c.amount_cents)}</TableCell>
          <TableCell className="text-right"><Button size="sm" variant="outline" disabled={locked} onClick={() => pay([c.id], true)}><Check/> Marcar como pago</Button></TableCell>
        </TableRow>)}</TableBody>
        <TableFooter><TableRow><TableCell>{cards(pending.length)} a pagar</TableCell><TableCell className="text-right tabular-nums">{formatMoney(sumOf(pending))}</TableCell><TableCell/></TableRow></TableFooter>
      </Table>}
    </Surface>
    <Surface flush title="Pagamentos recebidos" note="O pagamento só pode ser desfeito enquanto a carta está no cofre, antes de entrar em um envio.">
      {paid.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Nenhum pagamento confirmado ainda.</p> : <Table>
        <TableHeader><TableRow><TableHead>Carta</TableHead><TableHead>Confirmado em</TableHead><TableHead>Onde está</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="w-0"><span className="sr-only">Ação</span></TableHead></TableRow></TableHeader>
        <TableBody>{paidPage.rows.map(c => <TableRow key={c.id}>
          <CardCell card={c}/>
          <TableCell className="whitespace-normal text-muted-foreground">{c.paid_at ? formatDateTime(c.paid_at) : "—"}{c.paid_by && <span className="block text-xs">por {c.paid_by}</span>}</TableCell>
          <TableCell><Badge tone={CARD_STATE[c.state][1]} pulse={false}>{CARD_STATE[c.state][0]}</Badge></TableCell>
          <TableCell className="text-right font-semibold tabular-nums">{formatMoney(c.amount_cents)}</TableCell>
          <TableCell className="text-right">{c.state === "vault" && <Button size="sm" variant="ghost" disabled={locked} onClick={() => pay([c.id], false)}><Undo2/> Desfazer</Button>}</TableCell>
        </TableRow>)}</TableBody>
        <TableFooter><TableRow><TableCell colSpan={3}>{cards(paid.length)} {paid.length === 1 ? "paga" : "pagas"}</TableCell><TableCell className="text-right tabular-nums">{formatMoney(sumOf(paid))}</TableCell><TableCell/></TableRow></TableFooter>
      </Table>}
      <Pager {...paidPage.pager} label="Pagamentos recebidos"/>
    </Surface>
    <Confirm open={askAll} onOpenChange={setAskAll} title="Confirmar o pagamento de todas as pendências?" action="Marcar todas como pagas" onConfirm={() => pay(pending.map(c => c.id), true)}
      description={<>{cards(pending.length)}, somando <b>{formatMoney(sumOf(pending))}</b>, entram no cofre do cliente. Dá para desfazer carta por carta enquanto elas estiverem no cofre.</>}/>
  </div>;
}

/** The cards the store is keeping for the client, and the shipments they asked for. */
function VaultTab({ all, shipments }: { all: VaultCard[]; shipments: VaultShipment[] }) {
  const kept = all.filter(c => c.state === "vault");
  return <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
    <Surface title="Guardadas no cofre" note={kept.length ? `${cards(kept.length)}, somando ${formatMoney(sumOf(kept))}. O cliente pede o envio pelo site, em Cofre.` : undefined}>
      {kept.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma carta no cofre agora. As cartas entram aqui quando o pagamento é confirmado.</p>
        : <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{kept.map(c => <MediaCard key={c.id} dense image={{ src: c.front_url, alt: cardLabel(c), fit: "contain" }} placeholder="Sem foto"
          title={cardLabel(c)} meta={<><span>{cardState(c)}</span><span>{c.language}</span></>}
          figures={[{ label: "Arremate", value: formatMoney(c.amount_cents) }]} footer={<span className="truncate text-xs text-muted-foreground">{c.auction_name}</span>}/>)}</ul>}
    </Surface>
    <Surface flush title="Envios" note="Pedidos de envio feitos a partir do cofre." actions={<Button asChild size="sm" variant="ghost"><Link href="/equipe/pedidos"><Package/> Abrir pedidos de envio</Link></Button>}>
      {shipments.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Este cliente ainda não pediu nenhum envio.</p> : <Table>
        <TableHeader><TableRow><TableHead>Pedido</TableHead><TableHead>Situação</TableHead><TableHead>Destino</TableHead><TableHead className="text-right">Cartas</TableHead><TableHead className="text-right">Frete</TableHead></TableRow></TableHeader>
        <TableBody>{shipments.map(s => { const [label, tone] = shipmentState(s); return <TableRow key={s.id}>
          <TableCell className="whitespace-normal"><span className="font-medium">{s.id}</span><span className="block text-xs text-muted-foreground">Pedido em {formatDateTime(s.created_at)}</span></TableCell>
          <TableCell className="whitespace-normal"><Badge tone={tone} pulse={false}>{label}</Badge>{s.tracking && <span className="mt-1 block text-xs text-muted-foreground">Rastreio: <span className="font-medium text-foreground">{s.tracking}</span></span>}</TableCell>
          <TableCell>{s.city}/{s.state}</TableCell>
          <TableCell className="text-right tabular-nums">{s.cards}</TableCell>
          <TableCell className="text-right tabular-nums">{s.total_cents ? formatMoney(s.total_cents) : "—"}{s.service && <span className="block text-xs text-muted-foreground">{s.service}</span>}</TableCell>
        </TableRow>; })}</TableBody>
      </Table>}
    </Surface>
  </div>;
}

/** Who the client is and where their packages go. */
function Shipping({ data }: { data: ClientData }) {
  const { client, addresses, activity } = data;
  const facts: [string, string][] = [
    ["Nome completo", client.name || "Não informado"], ["CPF", cpfText(client.cpf)],
    ["WhatsApp", phoneText(client.phone) || (client.pending_phone ? `${phoneText(client.pending_phone)} (aguardando confirmação)` : "Não confirmado")],
    ["E-mail", client.email ?? "Sem cadastro no site"], ["Perfil criado em", formatDateTime(client.created_at)],
    ["Último voto", activity.last_vote_at ? `${formatDateTime(activity.last_vote_at)} (${activity.votes} ${activity.votes === 1 ? "voto" : "votos"} em ${activity.auctions} ${activity.auctions === 1 ? "leilão" : "leilões"})` : "Nunca votou"],
  ];
  return <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
    <Surface title="Dados do cliente"><dl className="grid gap-4">{facts.map(([label, value]) => <Fact key={label} label={label}>{value}</Fact>)}</dl></Surface>
    <Surface title="Endereços de envio" note="Cadastrados pelo cliente no perfil do site.">
      {addresses.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">Nenhum endereço cadastrado. O cliente informa o endereço no perfil antes de pedir o primeiro envio.</p>
        : <ul className="grid gap-3 sm:grid-cols-2">{addresses.map(a => <li key={a.id} className="grid content-start gap-1 rounded-xl border p-4 text-sm">
          <p className="flex flex-wrap items-center gap-2 font-semibold"><MapPin className="size-4 text-muted-foreground" aria-hidden="true"/>{a.label || "Endereço"}{a.is_default === 1 && <Badge tone="info" pulse={false}>Padrão</Badge>}</p>
          <p>{a.recipient}</p>
          <p className="text-muted-foreground">{a.street}, {a.number}{a.complement ? `, ${a.complement}` : ""}<br/>{a.district} · {a.city}/{a.state}<br/>CEP {cepText(a.cep)}</p>
        </li>)}</ul>}
    </Surface>
  </div>;
}

function Notes({ id, initial, locked, onSaved }: { id: string; initial: string; locked: boolean; onSaved: () => void }) {
  const [notes, setNotes] = useState(initial), [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { await api(`/api/staff/clients/${id}`, "POST", { notes }); toast.success("Observações salvas."); onSaved(); }
    catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  }
  return <Surface aria-label="Observações" bodyClassName="grid gap-3">
    <Field label="Observações da equipe" htmlFor="client-notes" hint="Só a equipe vê. Ex.: combinados de pagamento, preferências de envio.">
      <Textarea id="client-notes" value={notes} onChange={e => setNotes(e.target.value)} maxLength={2000} rows={3} readOnly={locked}/>
    </Field>
    <Button variant="outline" className="justify-self-start" disabled={locked || busy || notes === initial} onClick={save}><Save/> {busy ? "Salvando…" : "Salvar observações"}</Button>
  </Surface>;
}

export default function ClientDetail({ id }: { id: string }) {
  const { data, error, reload } = useLoad<ClientData>(`/api/staff/clients/${id}`);
  const [tab, setTab] = useState<Tab>("financeiro"), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false);
  if (!data) return <Page><PageHeader title="Cliente" back={BACK}/>{error ? <ErrorBox>{error}</ErrorBox> : <Loading/>}</Page>;
  const { client, cards: all, shipments, sample } = data, blocked = client.status === "blocked", locked = sample || busy;
  const pending = all.filter(c => c.state === "pending"), kept = all.filter(c => c.state === "vault"), onTheWay = all.filter(c => c.state === "shipping").length, sent = all.filter(c => c.state === "shipped").length;
  const total = sumOf(all), owed = sumOf(pending);
  async function post(body: unknown, done: string) {
    setBusy(true);
    try { await api(`/api/staff/clients/${id}`, "POST", body); toast.success(done); }
    catch (e) { toast.error(errorText(e)); }
    setBusy(false); void reload();
  }
  const pay = (ids: string[], paid: boolean) => void post({ payment: { awardIds: ids, paid } }, paid ? (ids.length === 1 ? "Pagamento confirmado. A carta está no cofre." : "Pagamentos confirmados. As cartas estão no cofre.") : "Pagamento desfeito.");
  const setStatus = (status: "active" | "blocked") => void post({ status }, status === "blocked" ? "Cliente bloqueado." : "Cliente desbloqueado.");
  return <Page>
    <PageHeader title={client.name || "Sem nome"} back={BACK} badge={<>{blocked && <BlockedBadge/>}{sample && <Badge tone="live" pulse={false}>Exemplo</Badge>}</>}>
      {blocked ? <Button variant="outline" disabled={locked} onClick={() => setStatus("active")}><UserCheck/> Desbloquear</Button>
        : <Button variant="destructive" disabled={locked} onClick={() => setAsk(true)}><Ban/> Bloquear</Button>}
    </PageHeader>
    {sample && <SampleNotice>Este cliente é inventado, para mostrar como a tela fica quando há arremates, pagamentos e cartas no cofre. Nada é salvo nele.</SampleNotice>}
    {blocked && <Notice tone="bad" icon={Ban}>Os votos deste cliente continuam sendo registrados, mas não contam para arrematar cartas.</Notice>}
    <ErrorBox>{error}</ErrorBox>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Stat icon={Banknote} label="Total arrematado" count={total} format={formatMoney} note={`${cards(all.length)} em leilões finalizados`}/>
      <Stat icon={CircleDollarSign} delay={0.05} label="Recebido" count={total - owed} format={formatMoney} note={`${cards(all.length - pending.length)} ${all.length - pending.length === 1 ? "paga" : "pagas"}`}/>
      <Stat icon={Wallet} delay={0.1} label="Pendente" count={owed} format={formatMoney} note={pending.length ? `${cards(pending.length)} aguardando pagamento` : "Nada a receber"}/>
      <Stat icon={Vault} delay={0.15} label="No cofre" count={kept.length} note={`${onTheWay} em envio · ${sent} ${sent === 1 ? "enviada" : "enviadas"}`}/>
    </div>
    <Reveal delay={0.1} className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <PillTabs label="Seções do cliente" value={tab} onChange={setTab} items={[
        { value: "financeiro", label: "Financeiro", icon: Wallet, count: pending.length || undefined },
        { value: "cofre", label: "Cofre", icon: Vault, count: kept.length || undefined },
        { value: "envio", label: "Dados de envio", icon: MapPin },
      ]}/>
      {tab === "financeiro" ? <Money all={all} locked={locked} pay={pay}/> : tab === "cofre" ? <VaultTab all={all} shipments={shipments}/> : <Shipping data={data}/>}
    </Reveal>
    <Reveal delay={0.15}><Notes key={client.notes ?? ""} id={id} initial={client.notes ?? ""} locked={sample} onSaved={reload}/></Reveal>
    <Confirm open={ask} onOpenChange={setAsk} destructive title="Bloquear este cliente?" action="Bloquear cliente" onConfirm={() => setStatus("blocked")}
      description="Os votos dele deixam de contar para arrematar cartas, inclusive nos leilões em andamento. O que ele já arrematou não muda, e o bloqueio pode ser desfeito a qualquer momento."/>
  </Page>;
}
