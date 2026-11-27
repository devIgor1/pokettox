"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Ban, Copy, FileDown, Gavel, Pencil, Plus, Redo2, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { CARD_LANGUAGES, formatMoney, parseMoney } from "@/lib/auction";
import { formatDateTime, formatMoment } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Confirm, ErrorBox, Field, Loading, StatusBadge, Thumb, api, errorText, personText, phoneText, useLoad } from "../panel-ui";

type Person = { key: string; participantId: string | null; name: string | null; phone: string | null };
type Vote = { id: string; who: string; selected: string[]; voted_at: number; late: boolean; blocked: boolean };
type Card = {
  id: string; name: string; label: string; state: string; collection: string | null; language: string; status: string; title: string | null;
  start_cents: number | null; increment_cents: number | null; base_cents: number | null; front_url: string | null; back_url: string | null; media_url: string | null;
  published: boolean; bids: number; final_cents: number | null; winner: Person | null; provisional: boolean; source: string | null; events: Vote[]; runner_up: { person: Person; amount_cents: number } | null;
};
type Buyer = Person & { cards: { card_id: string; label: string; state: string; amount_cents: number; provisional: boolean }[]; count: number; total_cents: number };
type Snapshot = { buyer: string | null; amount_cents: number | null; status: string };
type Audit = { id: string; admin_email: string; entity_id: string; action: string; before: Snapshot | null; after: Snapshot | null; reason: string; created_at: number };
type Detail = {
  auction: { id: string; name: string; status: string; subject: string | null; starts_at: number | null; ends_at: number | null; spoilers: string[] };
  cards: Card[]; people: Person[]; buyers: Buyer[]; audit: Audit[];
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
          <p className="rounded-lg bg-muted px-3 py-2 text-sm">{buyer ? <><b>{personText(buyer)}</b> {buyer.name && phoneText(buyer.phone)} <button type="button" className="ml-1 font-semibold text-primary underline" onClick={() => setBuyer(null)}>desfazer</button></> : current ? <>Atual: <b>{personText(current)}</b> (mantido)</> : "Ninguém escolhido."}</p>
          <Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar participante por nome, telefone ou e-mail" aria-label="Buscar participante" autoComplete="off"/>
          <ul className="grid max-h-44 gap-1 overflow-y-auto" aria-label={query.trim().length >= 2 ? "Resultado da busca" : "Quem votou neste leilão"}>
            {options.length === 0 ? <li className="px-1 text-xs text-muted-foreground">{query.trim().length >= 2 ? "Nenhum participante encontrado." : "Digite para buscar entre todos os participantes."}</li>
              : options.map(p => <li key={p.key}><button type="button" onClick={() => setBuyer(p)} className={cn("flex w-full items-center justify-between gap-3 rounded-md border px-3 py-1.5 text-left text-sm hover:bg-muted", buyer?.key === p.key && "border-primary bg-secondary")}>
                <span className="font-medium">{personText(p)}</span><span className="text-xs text-muted-foreground">{p.name ? phoneText(p.phone) : ""}</span></button></li>)}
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

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return <div className="rounded-xl border bg-card p-4"><p className="text-xs font-semibold text-muted-foreground">{label}</p><p className="font-[family-name:Outfit] text-2xl font-semibold tabular-nums">{value}</p>{note && <p className="text-xs text-muted-foreground">{note}</p>}</div>;
}

export default function AuctionDetail({ id }: { id: string }) {
  const router = useRouter();
  const { data, error, reload } = useLoad<Detail>(`/api/staff/auctions/${id}`, 8000);
  const [tab, setTab] = useState("cards"), [ask, setAsk] = useState<"cancel" | "unschedule" | null>(null), [busy, setBusy] = useState(false);
  const [award, setAward] = useState<{ card: Card; runnerUp?: boolean } | null>(null), [removing, setRemoving] = useState<Card | null>(null), [buyer, setBuyer] = useState<string | null>(null);
  if (!data) return <main className="staff-shell"><h1>Leilão</h1>{error ? <ErrorBox>{error}</ErrorBox> : <Loading/>}</main>;
  const { auction, cards, summary, buyers, audit, people } = data;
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
  const ranking = (title: string, rows: Buyer[], value: (b: Buyer) => string) => <section className="overflow-hidden rounded-xl border bg-card" aria-label={title}>
    <h3 className="border-b px-4 py-3 text-sm font-semibold">{title}</h3>
    {rows.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">Nenhum arremate ainda.</p> : <ol>{rows.map((b, i) => <li key={b.key}>
      <button type="button" onClick={() => setBuyer(b.key)} className="flex w-full items-center gap-3 border-b px-4 py-2.5 text-left text-sm last:border-0 hover:bg-muted">
        <span className="w-6 font-semibold text-muted-foreground tabular-nums">{i + 1}º</span><span className="flex-1 font-medium">{personText(b)}</span><span className="font-semibold tabular-nums">{value(b)}</span>
      </button></li>)}</ol>}
  </section>;

  return <main className="staff-shell grid gap-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Button asChild variant="ghost"><Link href="/equipe/leiloes"><ArrowLeft/> Voltar aos leilões</Link></Button>
      <div className="flex flex-wrap gap-2">
        {auction.status !== "draft" && cards.length > 0 && <Button asChild variant="outline"><a href={`/api/staff/auctions/${id}/export`}><FileDown/> Exportar planilha</a></Button>}
        <Button variant="outline" disabled={busy} onClick={duplicate}><Copy/> Duplicar</Button>
        {auction.status === "draft" && <Button asChild><Link href={`/equipe/leiloes/${id}/editar`}><Pencil/> Editar</Link></Button>}
        {auction.status === "scheduled" && <Button variant="outline" disabled={busy} onClick={() => setAsk("unschedule")}><Undo2/> Voltar para rascunho</Button>}
        {(auction.status === "scheduled" || auction.status === "running") && <Button variant="destructive" disabled={busy} onClick={() => setAsk("cancel")}><Ban/> Cancelar leilão</Button>}
      </div>
    </div>
    <div>
      <div className="flex flex-wrap items-center gap-3"><h1 className="m-0!">{auction.name}</h1><StatusBadge status={auction.status}/></div>
      <p className="mt-1 text-sm text-muted-foreground">
        {[auction.subject ?? "Grupo não definido", auction.starts_at ? `Publicação: ${formatDateTime(auction.starts_at)}` : "Sem data", auction.ends_at ? `Encerramento: ${formatDateTime(auction.ends_at)}` : ""].filter(Boolean).join(" · ")}
      </p>
    </div>
    <ErrorBox>{error}</ErrorBox>
    <div className="grid gap-3 sm:grid-cols-3">
      <Stat label="Cartas arrematadas" value={`${summary.sold} de ${cards.length}`} note={partial}/>
      <Stat label="Valor total" value={formatMoney(summary.total_cents)} note={partial}/>
      <Stat label="Compradores" value={String(summary.buyers)} note={partial}/>
    </div>
    {auction.spoilers.length > 0 && <div className="flex flex-wrap gap-2" aria-label="Imagens de spoiler">{auction.spoilers.map((url, i) => <Thumb key={url} url={url} alt={`Spoiler ${i + 1}`} className="size-20"/>)}</div>}

    <Tabs value={tab} onValueChange={setTab}>
      <TabsList className="h-auto flex-wrap"><TabsTrigger value="cards">Cartas e lances</TabsTrigger><TabsTrigger value="results">Resultados</TabsTrigger><TabsTrigger value="awards">Arremates</TabsTrigger></TabsList>

      <TabsContent value="cards" className="mt-4">
        {cards.length === 0 && <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Este leilão não tem cartas.</p>}
        <ul className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((card, i) => {
          const photos = [card.front_url, card.back_url, card.media_url].filter((u): u is string => Boolean(u));
          return <li key={card.id} className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-xs">
            <div className="relative aspect-[4/3] bg-[#101a33]">
              {photos[0]
                ? <a href={photos[0]} target="_blank" rel="noopener noreferrer" aria-label={`Abrir a foto da frente de ${card.label}`} className="block size-full">
                  {/* eslint-disable-next-line @next/next/no-img-element -- stored card photo */}
                  <img src={photos[0]} alt={`Frente de ${card.label}`} loading="lazy" className="size-full object-contain p-2"/></a>
                : <span className="flex size-full items-center justify-center text-xs font-medium text-white/45">Sem foto</span>}
              <span className="absolute top-3 left-3 flex size-7 items-center justify-center rounded-full bg-white/90 text-xs font-bold tabular-nums shadow-sm">{i + 1}</span>
              <span className="absolute top-3 right-3 rounded-full shadow-sm"><StatusBadge status={card.status} kind="card"/></span>
              {photos.length > 1 && <span className="absolute right-3 bottom-3 flex gap-1.5">{photos.slice(1).map((url, n) => <a key={url} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir imagem ${n + 2} de ${card.label}`}><Thumb url={url} alt={`${card.label}, imagem ${n + 2}`} className="size-11 rounded-md border-white/70"/></a>)}</span>}
            </div>
            <div className="grid gap-3 p-4">
              <div>
                <h3 className="text-base leading-snug font-semibold">{card.label}</h3>
                <p className="text-sm text-muted-foreground">{[card.collection, language(card.language), card.state, card.base_cents ? `Liga ${formatMoney(card.base_cents)}` : ""].filter(Boolean).join(" · ")}</p>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-t pt-3 text-sm">
                <div><dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Valor inicial</dt><dd className="font-semibold tabular-nums">{money(card.start_cents)}</dd></div>
                <div><dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{card.provisional ? "Maior lance" : "Valor final"}</dt><dd className="font-semibold tabular-nums">{money(card.final_cents)}</dd></div>
                <div><dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Lances</dt><dd className="font-semibold tabular-nums">{card.bids}</dd></div>
                <div className="min-w-0"><dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{card.provisional ? "Na frente" : "Arrematante"}</dt><dd className="truncate font-semibold" title={personText(card.winner)}>{personText(card.winner)}</dd>{card.source === "staff" && <dd className="text-xs text-muted-foreground">Corrigido pela equipe</dd>}</div>
              </dl>
              <details className="border-t pt-3">
                <summary className="cursor-pointer text-sm font-semibold text-primary">Histórico de lances e votos ({card.events.length})</summary>
                {card.events.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">{card.published ? "Nenhum voto registrado." : "A carta ainda não foi publicada no grupo."}</p> : <ol className="mt-2 grid gap-2 text-sm">
                  {card.events.map(vote => <li key={vote.id} className={cn("grid gap-0.5", (vote.late || vote.blocked) && "text-muted-foreground")}>
                    <time className="text-xs text-muted-foreground tabular-nums">{formatMoment(vote.voted_at)}</time>
                    <span><b>{personText(person(vote.who))}</b> {vote.selected.length ? <>votou em <b>{vote.selected.join(", ")}</b></> : <b>removeu o voto</b>}{vote.late && " · depois do encerramento, não conta"}{vote.blocked && " · cliente bloqueado, não conta"}</span>
                  </li>)}
                </ol>}
              </details>
            </div>
          </li>;
        })}
        </ul>
      </TabsContent>

      <TabsContent value="results" className="mt-4 grid gap-4">
        {summary.provisional && <p className="rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-900">Leilão em andamento: os números mostram quem está na frente agora e só valem depois do encerramento.</p>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Valor total arrecadado" value={formatMoney(summary.total_cents)}/>
          <Stat label="Valor médio dos arremates" value={summary.sold ? formatMoney(summary.average_cents) : "—"}/>
          <Stat label="Cartas vendidas" value={`${summary.sold_percent.toLocaleString("pt-BR")}%`} note={`${summary.sold} de ${summary.published} publicadas`}/>
          <Stat label="Não arrematadas" value={String(summary.unsold)}/>
          <Stat label="Cartas publicadas" value={String(summary.published)} note={`${cards.length} cadastradas`}/>
          <Stat label="Cartas arrematadas" value={String(summary.sold)}/>
          <Stat label="Participantes" value={String(summary.participants)} note="Pessoas com voto válido"/>
          <Stat label="Compradores únicos" value={String(summary.buyers)}/>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {ranking("Ranking por cartas arrematadas", [...buyers].sort((a, b) => b.count - a.count || b.total_cents - a.total_cents), b => `${b.count} ${b.count === 1 ? "carta" : "cartas"}`)}
          {ranking("Ranking por valor arrematado", buyers, b => formatMoney(b.total_cents))}
        </div>
      </TabsContent>

      <TabsContent value="awards" className="mt-4 grid gap-4">
        {!finished && <p className="rounded-lg bg-muted px-4 py-2.5 text-sm text-muted-foreground">{auction.status === "running" ? "Os arremates abaixo são parciais. As correções ficam disponíveis depois do encerramento." : "Os arremates aparecem aqui depois que o leilão for publicado e encerrado."}</p>}
        {buyers.map(b => <section key={b.key} className="overflow-hidden rounded-xl border bg-card" aria-label={`Arremates de ${personText(b)}`}>
          <header className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-3">
            <h3 className="text-base font-semibold">{b.participantId ? <Link href={`/equipe/clientes/${b.participantId}`} className="hover:underline">{personText(b)}</Link> : personText(b)}</h3>
            <span className="text-sm text-muted-foreground">{b.name && b.phone ? phoneText(b.phone) : b.participantId ? "" : "Sem cadastro: votou com número oculto"}</span>
          </header>
          <Table>
            <TableHeader><TableRow><TableHead>Carta</TableHead><TableHead className="text-right">Valor</TableHead>{finished && <TableHead className="text-right">Ações</TableHead>}</TableRow></TableHeader>
            <TableBody>{b.cards.map(c => {
              const card = cards.find(x => x.id === c.card_id)!;
              return <TableRow key={c.card_id}>
                <TableCell className="whitespace-normal">{c.label}{c.state && <span className="text-muted-foreground"> · {c.state}</span>}</TableCell>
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
        </section>)}
        {buyers.length === 0 && <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhum arremate registrado.</p>}

        {finished && withoutAward.length > 0 && <section className="overflow-hidden rounded-xl border bg-card" aria-label="Cartas sem arremate">
          <h3 className="border-b px-4 py-3 text-base font-semibold">Cartas sem arremate</h3>
          <ul>{withoutAward.map(card => <li key={card.id} className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5 text-sm last:border-0">
            <span>{card.label} <StatusBadge status={card.status} kind="card"/></span>
            <span className="flex gap-1.5">
              <Button variant="outline" size="sm" onClick={() => setAward({ card })}><Plus/> Registrar arremate</Button>
              {card.status !== "unsold" && <Button variant="ghost" size="sm" onClick={() => setRemoving(card)}>Marcar como não arrematada</Button>}
            </span>
          </li>)}</ul>
        </section>}

        <section className="overflow-hidden rounded-xl border bg-card" aria-label="Histórico de alterações">
          <h3 className="border-b px-4 py-3 text-base font-semibold">Histórico de alterações administrativas</h3>
          {audit.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma correção foi feita neste leilão.</p> : <Table>
            <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Responsável</TableHead><TableHead>Alteração</TableHead><TableHead>Antes</TableHead><TableHead>Depois</TableHead><TableHead>Motivo</TableHead></TableRow></TableHeader>
            <TableBody>{audit.map(a => <TableRow key={a.id}>
              <TableCell className="whitespace-nowrap">{formatDateTime(a.created_at)}</TableCell><TableCell>{a.admin_email}</TableCell>
              <TableCell className="whitespace-normal"><b>{AUDIT_ACTIONS[a.action] ?? a.action}</b><span className="block text-xs text-muted-foreground">{cardName(a.entity_id)}</span></TableCell>
              <TableCell className="whitespace-normal">{snapshotText(a.before)}</TableCell><TableCell className="whitespace-normal">{snapshotText(a.after)}</TableCell><TableCell className="max-w-64 whitespace-normal">{a.reason}</TableCell>
            </TableRow>)}</TableBody>
          </Table>}
        </section>
      </TabsContent>
    </Tabs>

    {award && <AwardDialog key={award.card.id} auctionId={id} card={award.card} runnerUp={award.runnerUp} people={people} onClose={() => setAward(null)} onDone={done}/>}
    {removing && <RemoveDialog key={removing.id} auctionId={id} card={removing} onClose={() => setRemoving(null)} onDone={done}/>}
    <Dialog open={Boolean(shownBuyer)} onOpenChange={open => { if (!open) setBuyer(null); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Gavel className="size-4"/> {personText(shownBuyer)}</DialogTitle>
          <DialogDescription>{[shownBuyer?.name ? phoneText(shownBuyer.phone) : "", shownBuyer ? `${shownBuyer.count} ${shownBuyer.count === 1 ? "carta" : "cartas"}` : "", shownBuyer ? formatMoney(shownBuyer.total_cents) : ""].filter(Boolean).join(" · ")}</DialogDescription></DialogHeader>
        <ul className="grid gap-1.5 text-sm">{shownBuyer?.cards.map(c => <li key={c.card_id} className="flex justify-between gap-3 border-b pb-1.5 last:border-0"><span>{c.label}{c.state && <span className="text-muted-foreground"> · {c.state}</span>}</span><b className="tabular-nums">{formatMoney(c.amount_cents)}</b></li>)}</ul>
        <DialogFooter>{shownBuyer?.participantId && <Button asChild variant="outline"><Link href={`/equipe/clientes/${shownBuyer.participantId}`}>Abrir o cliente</Link></Button>}<Button variant="outline" onClick={() => { setBuyer(null); setTab("awards"); }}>Ver na aba Arremates</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <Confirm open={Boolean(ask)} onOpenChange={open => { if (!open) setAsk(null); }} destructive={ask === "cancel"}
      title={ask === "cancel" ? "Cancelar este leilão?" : "Voltar para rascunho?"} action={ask === "cancel" ? "Cancelar leilão" : "Voltar para rascunho"}
      description={ask === "cancel" ? (auction.status === "running" ? "O que já foi publicado continua no grupo, mas nada mais é publicado e os lances deixam de valer. Não dá para desfazer." : "A publicação programada não acontecerá. Não dá para desfazer.") : "A programação é desfeita e o leilão volta a poder ser editado. Depois é preciso programar de novo."}
      onConfirm={() => { if (ask) void lifecycle(ask); setAsk(null); }}/>
  </main>;
}
