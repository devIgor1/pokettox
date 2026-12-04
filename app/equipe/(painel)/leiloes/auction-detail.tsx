"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Ban, Banknote, Copy, FileDown, Gavel, Layers, Pencil, Plus, Redo2, Trash2, Undo2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { CARD_LANGUAGES, formatMoney, formatPercent, parseMoney, referenceName } from "@/lib/auction";
import { formatDateTime, formatMoment } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Avatar, CardName, CoverPill, EmptyState, MediaCard, Notice, Page, PageHeader, PillTabs, Stat, Surface, Timeline, TimelineItem } from "../panel-kit";
import { Confirm, ErrorBox, Field, Loading, StatusBadge, Thumb, api, errorText, personText, phoneText, statusLabel, statusTone, useLoad } from "../panel-ui";

type Person = { key: string; participantId: string | null; name: string | null; phone: string | null };
type Vote = { id: string; who: string; selected: string[]; voted_at: number; late: boolean; blocked: boolean };
type Card = {
  id: string; name: string; number: string | null; label: string; state: string; kind: string; language: string; status: string; title: string | null;
  owner_id: string | null; owner_name: string | null; commission_bps: number;
  start_cents: number | null; increment_cents: number | null; base_cents: number | null; front_url: string | null; back_url: string | null; media_url: string | null;
  published: boolean; bids: number; final_cents: number | null; winner: Person | null; provisional: boolean; source: string | null; events: Vote[]; runner_up: { person: Person; amount_cents: number } | null;
};
type OwnerSplit = { id: string | null; name: string | null; cards: number; sold: number; total_cents: number; commission_cents: number; payout_cents: number };
type Buyer = Person & { cards: { card_id: string; label: string; name: string; number: string | null; state: string; amount_cents: number; provisional: boolean }[]; count: number; total_cents: number };
type Snapshot = { buyer: string | null; amount_cents: number | null; status: string };
type Audit = { id: string; admin_email: string; entity_id: string; action: string; before: Snapshot | null; after: Snapshot | null; reason: string; created_at: number };
type Detail = {
  auction: { id: string; name: string; status: string; subject: string | null; starts_at: number | null; ends_at: number | null; spoilers: string[]; payment_days: number };
  cards: Card[]; people: Person[]; buyers: Buyer[]; owner_split: OwnerSplit[]; audit: Audit[];
  summary: { provisional: boolean; total_cents: number; published: number; sold: number; unsold: number; sold_percent: number; average_cents: number; participants: number; buyers: number };
};
const AUDIT_ACTIONS: Record<string, string> = {
  manual_award: "Arremate registrado manualmente", change_winner: "Arrematante alterado", change_amount: "Valor corrigido", change_award: "Arrematante e valor alterados",
  remove_award: "Arremate removido", mark_unsold: "Marcada como não arrematada",
};
const money = (cents: number | null) => cents === null ? "—" : formatMoney(cents);
const snapshotText = (s: Snapshot | null) => !s ? "—" : s.buyer ? `${s.buyer} · ${money(s.amount_cents)}` : s.status === "unsold" ? "Não arrematada" : "Sem arremate";

/** Registers or corrects an award: buyer (optional when only the amount changes), amount and the reason. */
function AwardDialog({ auctionId, card, people, runnerUp, onClose, onDone }: { auctionId: string; card: Card; people: Person[]; runnerUp?: boolean; onClose: () => void; onDone: () => void }) {
  // "Next in line": opens with the second best vote already chosen; staff only confirms and gives the reason.
  const next = runnerUp ? card.runner_up : null;
  const current = card.winner && !card.provisional ? card.winner : null;
  const [buyer, setBuyer] = useState<Person | null>(next?.person ?? null), [amount, setAmount] = useState(next ? formatMoney(next.amount_cents).slice(3) : card.final_cents ? formatMoney(card.final_cents).slice(3) : "");
  const [reason, setReason] = useState(next ? "Comprador desistiu; carta passada ao segundo lance." : ""), [query, setQuery] = useState(""), [found, setFound] = useState<Person[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    const q = query.trim();
    const timer = setTimeout(async () => {
      if (q.length < 2) return setFound([]);
      try {
        const result = await api<{ participants: { id: string; name: string | null; phone: string | null }[] }>(`/api/staff/participants?q=${encodeURIComponent(q)}`);
        setFound(result.participants.map(p => ({ key: p.id, participantId: p.id, name: p.name, phone: p.phone })));
      } catch { setFound([]); }
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);
  // Who voted in this auction comes first; the search reaches every other participant.
  const voters = people.filter(p => p.participantId && p.key !== current?.key);
  const options = query.trim().length >= 2 ? found : voters;
  async function submit() {
    const amountCents = parseMoney(amount);
    if (!current && !buyer) return setError("Escolha quem arrematou a carta.");
    if (!amountCents) return setError("Informe o valor do arremate, como 50 ou 12,50.");
    if (reason.trim().length < 3) return setError("Explique o motivo da alteração.");
    setBusy(true); setError("");
    try {
      await api(`/api/staff/auctions/${auctionId}/award`, "POST", { cardId: card.id, participantId: buyer?.participantId ?? undefined, amountCents, reason });
      toast.success(current ? "Arremate corrigido." : "Arremate registrado.");
      onDone();
    } catch (e) { setError(errorText(e)); setBusy(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
      <DialogHeader><DialogTitle>{next ? "Passar ao segundo lance" : current ? "Corrigir arremate" : "Registrar arremate"}</DialogTitle><DialogDescription>{card.label}{card.state ? ` · ${card.state}` : ""}. A alteração fica registrada no histórico, com o seu e-mail e o motivo. Os votos originais não mudam.</DialogDescription></DialogHeader>
      <div className="grid gap-4">
        <div className="grid gap-2">
          <span className="text-sm font-semibold">Arrematante</span>
          <p className="rounded-xl border bg-muted/60 px-3 py-2 text-sm">{buyer ? <><b>{personText(buyer)}</b> {buyer.name && phoneText(buyer.phone)} <button type="button" className="ml-1 font-semibold text-primary underline" onClick={() => setBuyer(null)}>desfazer</button></> : current ? <>Atual: <b>{personText(current)}</b> (mantido)</> : "Ninguém escolhido."}</p>
          <Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar participante por nome, telefone ou e-mail" aria-label="Buscar participante" autoComplete="off"/>
          <ul className="grid max-h-44 gap-1 overflow-y-auto" aria-label={query.trim().length >= 2 ? "Resultado da busca" : "Quem votou neste leilão"}>
            {options.length === 0 ? <li className="px-1 text-xs text-muted-foreground">{query.trim().length >= 2 ? "Nenhum participante encontrado." : "Digite para buscar entre todos os participantes."}</li>
              : options.map(p => <li key={p.key}><button type="button" onClick={() => setBuyer(p)} className={cn("flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-muted", buyer?.key === p.key && "border-primary bg-primary/10")}>
                <Avatar name={personText(p)} className="size-6 text-[10px]"/><span className="flex-1 font-medium">{personText(p)}</span><span className="text-xs text-muted-foreground">{p.name ? phoneText(p.phone) : ""}</span></button></li>)}
          </ul>
        </div>
        <Field label="Valor do arremate (R$)" htmlFor="award-amount"><Input id="award-amount" value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" placeholder="70" autoComplete="off"/></Field>
        <Field label="Motivo da alteração" htmlFor="award-reason"><Textarea id="award-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} rows={2} placeholder="Ex.: comprador desistiu e a carta foi para o segundo lance"/></Field>
        <ErrorBox>{error}</ErrorBox>
      </div>
      <DialogFooter><Button variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button><Button disabled={busy} onClick={submit}>{busy ? "Salvando…" : current ? "Salvar correção" : "Registrar arremate"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

function RemoveDialog({ auctionId, card, onClose, onDone }: { auctionId: string; card: Card; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit() {
    if (reason.trim().length < 3) return setError("Explique o motivo da alteração.");
    setBusy(true); setError("");
    try { await api(`/api/staff/auctions/${auctionId}/remove-award`, "POST", { cardId: card.id, reason }); toast.success("Carta marcada como não arrematada."); onDone(); }
    catch (e) { setError(errorText(e)); setBusy(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader><DialogTitle>{card.winner ? "Remover este arremate?" : "Marcar como não arrematada?"}</DialogTitle>
        <DialogDescription>{card.label}{card.winner ? `: o arremate de ${personText(card.winner)} (${money(card.final_cents)}) será removido e a` : ": a"} carta ficará como não arrematada. Resultados e rankings são recalculados; a alteração fica no histórico.</DialogDescription></DialogHeader>
      <Field label="Motivo da alteração" htmlFor="remove-reason"><Textarea id="remove-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} rows={2}/></Field>
      <ErrorBox>{error}</ErrorBox>
      <DialogFooter><Button variant="outline" disabled={busy} onClick={onClose}>Voltar</Button><Button variant="destructive" disabled={busy} onClick={submit}>{busy ? "Salvando…" : card.winner ? "Remover arremate" : "Marcar como não arrematada"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

const TABS = [{ value: "cards", label: "Cartas e lances" }, { value: "results", label: "Resultados" }, { value: "awards", label: "Arremates" }] as const;

export default function AuctionDetail({ id }: { id: string }) {
  const router = useRouter();
  const { data, error, reload } = useLoad<Detail>(`/api/staff/auctions/${id}`, 8000);
  const [tab, setTab] = useState("cards"), [ask, setAsk] = useState<"cancel" | "unschedule" | null>(null), [busy, setBusy] = useState(false);
  const [award, setAward] = useState<{ card: Card; runnerUp?: boolean } | null>(null), [removing, setRemoving] = useState<Card | null>(null), [buyer, setBuyer] = useState<string | null>(null);
  if (!data) return <Page><PageHeader title="Leilão" back={{ href: "/equipe/leiloes", label: "Voltar aos leilões" }}/>{error ? <ErrorBox>{error}</ErrorBox> : <Loading/>}</Page>;
  const { auction, cards, summary, buyers, owner_split: owners, audit, people } = data;
  const person = (key: string) => people.find(p => p.key === key) ?? null;
  const finished = auction.status === "finished", partial = summary.provisional ? "Parcial, até o encerramento" : undefined;
  const language = (code: string) => CARD_LANGUAGES.find(([c]) => c === code)?.[1] ?? code;
  const cardName = (cardId: string) => cards.find(c => c.id === cardId)?.label ?? "Carta removida";
  const shownBuyer = buyers.find(b => b.key === buyer);
  const withoutAward = cards.filter(c => !c.winner && c.status !== "cancelled");

  async function lifecycle(action: "cancel" | "unschedule") {
    setBusy(true);
    try {
      await api(`/api/staff/auctions/${id}/${action}`, "POST");
      toast.success(action === "cancel" ? "Leilão cancelado." : "Leilão de volta ao rascunho.");
      if (action === "unschedule") return router.push(`/equipe/leiloes/${id}/editar`);
    } catch (e) { toast.error(errorText(e)); }
    setBusy(false); void reload();
  }
  async function duplicate() {
    setBusy(true);
    try {
      const copy = await api<{ id: string }>(`/api/staff/auctions/${id}/duplicate`, "POST");
      toast.success("Cópia criada como rascunho.");
      return router.push(`/equipe/leiloes/${copy.id}/editar`);
    } catch (e) { toast.error(errorText(e)); }
    setBusy(false);
  }
  const done = () => { setAward(null); setRemoving(null); void reload(); };
  const ranking = (title: string, rows: Buyer[], value: (b: Buyer) => string) => <Surface flush title={title} aria-label={title}>
    {rows.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">Nenhum arremate ainda.</p> : <ol>{rows.map((b, i) => <li key={b.key} className="border-b last:border-0">
      <button type="button" onClick={() => setBuyer(b.key)} className="flex w-full items-center gap-3 px-5 py-2.5 text-left text-sm transition-colors hover:bg-muted/60">
        <span className={cn("w-6 font-semibold tabular-nums", i === 0 ? "text-(--gold)" : "text-muted-foreground")}>{i + 1}º</span><Avatar name={personText(b)} className="size-7 text-[11px]"/><span className="min-w-0 flex-1 truncate font-medium">{personText(b)}</span><span className="font-semibold tabular-nums">{value(b)}</span>
      </button></li>)}</ol>}
  </Surface>;

  return <Page>
    <PageHeader back={{ href: "/equipe/leiloes", label: "Voltar aos leilões" }} title={auction.name} badge={<StatusBadge status={auction.status}/>}
      description={[auction.subject ?? "Grupo não definido", auction.starts_at ? `Publicação: ${formatDateTime(auction.starts_at)}` : "Sem data", auction.ends_at ? `Encerramento: ${formatDateTime(auction.ends_at)}` : "",
        `Pagamento em até ${auction.payment_days} ${auction.payment_days === 1 ? "dia" : "dias"}`].filter(Boolean).join(" · ")}>
      {auction.status !== "draft" && cards.length > 0 && <Button asChild variant="outline"><a href={`/api/staff/auctions/${id}/export`}><FileDown/> Exportar planilha</a></Button>}
      <Button variant="outline" disabled={busy} onClick={duplicate}><Copy/> Duplicar</Button>
      {auction.status === "draft" && <Button asChild><Link href={`/equipe/leiloes/${id}/editar`}><Pencil/> Editar</Link></Button>}
      {auction.status === "scheduled" && <Button variant="outline" disabled={busy} onClick={() => setAsk("unschedule")}><Undo2/> Voltar para rascunho</Button>}
      {(auction.status === "scheduled" || auction.status === "running") && <Button variant="destructive" disabled={busy} onClick={() => setAsk("cancel")}><Ban/> Cancelar leilão</Button>}
    </PageHeader>
    <ErrorBox>{error}</ErrorBox>
    <div className="grid gap-3 sm:grid-cols-3">
      <Stat label="Cartas arrematadas" value={`${summary.sold} de ${cards.length}`} note={partial} icon={Layers}/>
      <Stat label="Valor total" count={summary.total_cents} format={formatMoney} note={partial} icon={Banknote} delay={0.05}/>
      <Stat label="Compradores" count={summary.buyers} note={partial} icon={Users} delay={0.1}/>
    </div>
    {auction.spoilers.length > 0 && <div className="flex flex-wrap gap-2" aria-label="Imagens de spoiler">{auction.spoilers.map((url, i) => <Thumb key={url} url={url} alt={`Spoiler ${i + 1}`} className="size-20"/>)}</div>}

    <PillTabs value={tab} onChange={setTab} items={TABS} label="Seções do leilão" className="justify-self-start"/>

      {tab === "cards" && <div role="tabpanel" aria-label="Cartas e lances">
        {cards.length === 0 && <EmptyState icon={Layers} title="Este leilão não tem cartas."/>}
        <ul className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((card, i) => {
          const photos = [card.front_url, card.back_url, card.media_url].filter((u): u is string => Boolean(u));
          return <MediaCard key={card.id} index={i + 1}
            image={{ src: photos[0], alt: `Frente de ${card.label}`, fit: "contain", href: photos[0], hrefLabel: `Abrir a foto da frente de ${card.label}` }} placeholder="Sem foto"
            pill={<CoverPill tone={statusTone(card.status, "card")}>{statusLabel(card.status, "card")}</CoverPill>}
            corner={photos.length > 1 ? photos.slice(1).map((url, n) => <a key={url} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir imagem ${n + 2} de ${card.label}`}><Thumb url={url} alt={`${card.label}, imagem ${n + 2}`} className="size-11 rounded-md border-white/30"/></a>) : undefined}
            title={card.name}
            meta={[card.number && `nº ${card.number}`, language(card.language), card.state, card.base_cents ? `${referenceName(card.kind)} ${formatMoney(card.base_cents)}` : ""].filter(Boolean).join(" · ")}
            figures={[
              { label: "Valor inicial", value: money(card.start_cents) }, { label: "Lances", value: card.bids },
              { label: card.provisional ? "Maior lance" : "Valor final", value: money(card.final_cents), end: true, muted: card.final_cents === null },
            ]}>
            {card.owner_name && <p className="text-xs text-muted-foreground">Dono: <span className="font-medium text-foreground">{card.owner_name}</span> · comissão da loja de {formatPercent(card.commission_bps)}</p>}
            <div className="flex items-center gap-2.5 border-t pt-3">
              {card.winner && <Avatar name={personText(card.winner)} className="size-8 text-[11px]"/>}
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{card.provisional ? "Na frente" : "Arrematante"}</p>
                <p className="truncate text-sm font-medium" title={personText(card.winner)}>{personText(card.winner)}</p>
                {card.source === "staff" && <p className="text-xs text-muted-foreground">Corrigido pela equipe</p>}
              </div>
            </div>
            <details className="border-t pt-3">
              <summary className="cursor-pointer text-sm font-semibold text-primary">Histórico de lances e votos ({card.events.length})</summary>
              {card.events.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">{card.published ? "Nenhum voto registrado." : "A carta ainda não foi publicada no grupo."}</p> : <Timeline className="mt-3 gap-3">
                {card.events.map(vote => <TimelineItem key={vote.id} time={formatMoment(vote.voted_at)} tone={vote.late || vote.blocked ? "neutral" : vote.selected.length ? "good" : "bad"}>
                  <span className={cn((vote.late || vote.blocked) && "text-muted-foreground")}><b>{personText(person(vote.who))}</b> {vote.selected.length ? <>votou em <b>{vote.selected.join(", ")}</b></> : <b>removeu o voto</b>}{vote.late && " · depois do encerramento, não conta"}{vote.blocked && " · cliente bloqueado, não conta"}</span>
                </TimelineItem>)}
              </Timeline>}
            </details>
          </MediaCard>;
        })}
        </ul>
      </div>}

      {tab === "results" && <div role="tabpanel" aria-label="Resultados" className="grid gap-4">
        {summary.provisional && <Notice tone="warn">Leilão em andamento: os números mostram quem está na frente agora e só valem depois do encerramento.</Notice>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Valor total arrecadado" count={summary.total_cents} format={formatMoney}/>
          {summary.sold ? <Stat label="Valor médio dos arremates" count={summary.average_cents} format={formatMoney} delay={0.04}/> : <Stat label="Valor médio dos arremates" value="—" delay={0.04}/>}
          <Stat label="Cartas vendidas" value={`${summary.sold_percent.toLocaleString("pt-BR")}%`} note={`${summary.sold} de ${summary.published} publicadas`} delay={0.08}/>
          <Stat label="Não arrematadas" count={summary.unsold} delay={0.12}/>
          <Stat label="Cartas publicadas" count={summary.published} note={`${cards.length} cadastradas`} delay={0.16}/>
          <Stat label="Cartas arrematadas" count={summary.sold} delay={0.2}/>
          <Stat label="Participantes" count={summary.participants} note="Pessoas com voto válido" delay={0.24}/>
          <Stat label="Compradores únicos" count={summary.buyers} delay={0.28}/>
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {ranking("Ranking por cartas arrematadas", [...buyers].sort((a, b) => b.count - a.count || b.total_cents - a.total_cents), b => `${b.count} ${b.count === 1 ? "carta" : "cartas"}`)}
          {ranking("Ranking por valor arrematado", buyers, b => formatMoney(b.total_cents))}
        </div>
        {owners.some(o => o.id) && <Surface flush title="Divisão por dono" note="O que cada dono vendeu neste leilão, a comissão da loja (a de cada carta) e o valor a repassar." aria-label="Divisão por dono">
          <Table>
            <TableHeader><TableRow><TableHead>Dono</TableHead><TableHead className="text-right">Cartas vendidas</TableHead><TableHead className="text-right">Valor vendido</TableHead><TableHead className="text-right">Comissão da loja</TableHead><TableHead className="text-right">A repassar</TableHead></TableRow></TableHeader>
            <TableBody>{owners.map(o => <TableRow key={o.id ?? "none"}>
              <TableCell className="whitespace-normal font-medium">{o.id ? o.name ?? "Dono removido" : <span className="font-normal text-muted-foreground">Sem dono informado</span>}</TableCell>
              <TableCell className="text-right tabular-nums">{o.sold} <span className="text-muted-foreground">de {o.cards}</span></TableCell>
              <TableCell className="text-right tabular-nums">{formatMoney(o.total_cents)}</TableCell>
              <TableCell className="text-right tabular-nums">{o.id ? formatMoney(o.commission_cents) : "—"}</TableCell>
              <TableCell className="text-right font-semibold tabular-nums">{o.id ? formatMoney(o.payout_cents) : "—"}</TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </Surface>}
      </div>}

      {tab === "awards" && <div role="tabpanel" aria-label="Arremates" className="grid gap-4">
        {!finished && <Notice>{auction.status === "running" ? "Os arremates abaixo são parciais. As correções ficam disponíveis depois do encerramento." : "Os arremates aparecem aqui depois que o leilão for publicado e encerrado."}</Notice>}
        {buyers.map(b => <Surface key={b.key} flush aria-label={`Arremates de ${personText(b)}`}
          title={<span className="flex items-center gap-2.5"><Avatar name={personText(b)} className="size-7 text-[11px]"/>{b.participantId ? <Link href={`/equipe/clientes/${b.participantId}`} className="hover:underline">{personText(b)}</Link> : personText(b)}</span>}
          actions={<span className="text-sm text-muted-foreground">{b.name && b.phone ? phoneText(b.phone) : b.participantId ? "" : "Sem cadastro: votou com número oculto"}</span>}>
          <Table>
            <TableHeader><TableRow><TableHead>Carta</TableHead><TableHead className="text-right">Valor</TableHead>{finished && <TableHead className="text-right">Ações</TableHead>}</TableRow></TableHeader>
            <TableBody>{b.cards.map(c => {
              const card = cards.find(x => x.id === c.card_id)!;
              return <TableRow key={c.card_id}>
                <TableCell className="whitespace-normal"><CardName name={c.name} number={c.number} state={c.state}/></TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(c.amount_cents)}</TableCell>
                {finished && <TableCell><div className="flex justify-end gap-1.5">
                  {card.runner_up && <Button variant="outline" size="sm" onClick={() => setAward({ card, runnerUp: true })} title={`${personText(card.runner_up.person)} · ${formatMoney(card.runner_up.amount_cents)}`}><Redo2/> Passar ao 2º lance</Button>}
                  <Button variant="outline" size="sm" onClick={() => setAward({ card })}><Pencil/> Corrigir</Button>
                  <Button variant="ghost" size="sm" onClick={() => setRemoving(card)}><Trash2/> Remover</Button>
                </div></TableCell>}
              </TableRow>;
            })}</TableBody>
            <TableFooter><TableRow><TableCell>{b.count} {b.count === 1 ? "carta" : "cartas"}</TableCell><TableCell className="text-right tabular-nums">{formatMoney(b.total_cents)}</TableCell>{finished && <TableCell/>}</TableRow></TableFooter>
          </Table>
        </Surface>)}
        {buyers.length === 0 && <EmptyState icon={Gavel} title="Nenhum arremate registrado."/>}

        {finished && withoutAward.length > 0 && <Surface flush title="Cartas sem arremate" aria-label="Cartas sem arremate">
          <ul>{withoutAward.map(card => <li key={card.id} className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-2.5 text-sm last:border-0">
            <span className="flex flex-wrap items-center gap-2"><CardName name={card.name} number={card.number} state={card.state}/> <StatusBadge status={card.status} kind="card"/></span>
            <span className="flex flex-wrap gap-1.5">
              <Button variant="outline" size="sm" onClick={() => setAward({ card })}><Plus/> Registrar arremate</Button>
              {card.status !== "unsold" && <Button variant="ghost" size="sm" onClick={() => setRemoving(card)}>Marcar como não arrematada</Button>}
            </span>
          </li>)}</ul>
        </Surface>}

        <Surface flush title="Histórico de alterações administrativas" aria-label="Histórico de alterações">
          {audit.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma correção foi feita neste leilão.</p> : <Table>
            <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Responsável</TableHead><TableHead>Alteração</TableHead><TableHead>Antes</TableHead><TableHead>Depois</TableHead><TableHead>Motivo</TableHead></TableRow></TableHeader>
            <TableBody>{audit.map(a => <TableRow key={a.id}>
              <TableCell className="whitespace-nowrap">{formatDateTime(a.created_at)}</TableCell><TableCell>{a.admin_email}</TableCell>
              <TableCell className="whitespace-normal"><b>{AUDIT_ACTIONS[a.action] ?? a.action}</b><span className="block text-xs text-muted-foreground">{cardName(a.entity_id)}</span></TableCell>
              <TableCell className="whitespace-normal">{snapshotText(a.before)}</TableCell><TableCell className="whitespace-normal">{snapshotText(a.after)}</TableCell><TableCell className="max-w-64 whitespace-normal">{a.reason}</TableCell>
            </TableRow>)}</TableBody>
          </Table>}
        </Surface>
      </div>}

    {award && <AwardDialog key={award.card.id} auctionId={id} card={award.card} runnerUp={award.runnerUp} people={people} onClose={() => setAward(null)} onDone={done}/>}
    {removing && <RemoveDialog key={removing.id} auctionId={id} card={removing} onClose={() => setRemoving(null)} onDone={done}/>}
    <Dialog open={Boolean(shownBuyer)} onOpenChange={open => { if (!open) setBuyer(null); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Gavel className="size-4"/> {personText(shownBuyer)}</DialogTitle>
          <DialogDescription>{[shownBuyer?.name ? phoneText(shownBuyer.phone) : "", shownBuyer ? `${shownBuyer.count} ${shownBuyer.count === 1 ? "carta" : "cartas"}` : "", shownBuyer ? formatMoney(shownBuyer.total_cents) : ""].filter(Boolean).join(" · ")}</DialogDescription></DialogHeader>
        <ul className="grid gap-1.5 text-sm">{shownBuyer?.cards.map(c => <li key={c.card_id} className="flex justify-between gap-3 border-b pb-1.5 last:border-0 last:pb-0"><CardName name={c.name} number={c.number} state={c.state}/><b className="tabular-nums">{formatMoney(c.amount_cents)}</b></li>)}</ul>
        <DialogFooter>{shownBuyer?.participantId && <Button asChild variant="outline"><Link href={`/equipe/clientes/${shownBuyer.participantId}`}>Abrir o cliente</Link></Button>}<Button variant="outline" onClick={() => { setBuyer(null); setTab("awards"); }}>Ver na aba Arremates</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <Confirm open={Boolean(ask)} onOpenChange={open => { if (!open) setAsk(null); }} destructive={ask === "cancel"}
      title={ask === "cancel" ? "Cancelar este leilão?" : "Voltar para rascunho?"} action={ask === "cancel" ? "Cancelar leilão" : "Voltar para rascunho"}
      description={ask === "cancel" ? (auction.status === "running" ? "O que já foi publicado continua no grupo, mas nada mais é publicado e os lances deixam de valer. Não dá para desfazer." : "A publicação programada não acontecerá. Não dá para desfazer.") : "A programação é desfeita e o leilão volta a poder ser editado. Depois é preciso programar de novo."}
      onConfirm={() => { if (ask) void lifecycle(ask); setAsk(null); }}/>
  </Page>;
}
