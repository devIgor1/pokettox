"use client";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { CalendarDays, Gavel, Plus, Search, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/auction";
import { formatDateTime, spParts } from "@/lib/time";
import { DatePicker } from "../date-picker";
import { Confirm, ErrorBox, Field, Loading, Pick, StatusBadge, api, errorText, useLoad } from "../panel-ui";

type Auction = { id: string; name: string; status: string; starts_at: number | null; created_at: number; subject: string | null; cover: string | null; cards: number; sold: number; total_cents: number };
const STATUSES = [["all", "Todos os status"], ["draft", "Rascunho"], ["scheduled", "Programado"], ["running", "Em andamento"], ["finished", "Finalizado"], ["cancelled", "Cancelado"]] as const;
/** The list is split by where each auction is in its life. */
const SECTIONS: [string, string[]][] = [["Em andamento e programados", ["running", "scheduled"]], ["Rascunhos", ["draft"]], ["Edições anteriores", ["finished", "cancelled"]]];

function AuctionCard({ auction: a, onRemove }: { auction: Auction; onRemove: () => void }) {
  const draft = a.status === "draft", href = draft ? `/equipe/leiloes/${a.id}/editar` : `/equipe/leiloes/${a.id}`;
  const figures: [string, string][] = [["Cartas", String(a.cards)], ["Arrematadas", draft || a.status === "scheduled" ? "—" : String(a.sold)], ["Arrecadado", a.total_cents ? formatMoney(a.total_cents) : "—"]];
  return <li className="group relative flex flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-md">
    <div className="relative aspect-[16/9] overflow-hidden bg-[#101a33]">
      {a.cover
        /* eslint-disable-next-line @next/next/no-img-element -- stored spoiler image used as the cover */
        ? <img src={a.cover} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"/>
        : <span className="flex size-full flex-col items-center justify-center gap-1.5 text-xs font-medium text-white/45"><Gavel className="size-7"/> Sem imagem de spoiler</span>}
      <span className="absolute top-3 right-3 rounded-full shadow-sm"><StatusBadge status={a.status}/></span>
    </div>
    <div className="flex flex-1 flex-col gap-2 p-4">
      {/* The stretched link makes the whole card open the auction; the delete button sits above it. */}
      <h3 className="text-base leading-snug font-semibold"><Link href={href} className="outline-none after:absolute after:inset-0">{a.name}</Link></h3>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5"><CalendarDays className="size-4"/> {a.starts_at ? formatDateTime(a.starts_at).replace(", ", " · ") : "Sem data"}</span>
        {a.subject && <span className="flex min-w-0 items-center gap-1.5"><Users className="size-4 shrink-0"/> <span className="truncate">{a.subject}</span></span>}
      </p>
      <dl className="mt-auto grid grid-cols-3 gap-2 border-t pt-3">
        {figures.map(([label, value]) => <div key={label}><dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</dt><dd className="text-sm font-semibold tabular-nums">{value}</dd></div>)}
      </dl>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="font-semibold text-primary" aria-hidden="true">{draft ? "Editar rascunho" : "Visualizar"} →</span>
        {draft && <Button variant="ghost" size="sm" className="relative z-10 -mr-2" onClick={onRemove}><Trash2/> Excluir</Button>}
      </div>
    </div>
  </li>;
}

export default function AuctionsList() {
  const { data, error, reload } = useLoad<{ auctions: Auction[] }>("/api/staff/auctions", 15000);
  const [name, setName] = useState(""), [status, setStatus] = useState("all"), [from, setFrom] = useState(""), [to, setTo] = useState("");
  const [remove, setRemove] = useState<Auction | null>(null);
  const filtering = Boolean(name.trim() || status !== "all" || from || to);
  const day = (a: Auction) => a.starts_at ? spParts(a.starts_at).date : "";
  const rows = (data?.auctions ?? []).filter(a => a.name.toLowerCase().includes(name.trim().toLowerCase())
    && (status === "all" || a.status === status) && (!from || (day(a) && day(a) >= from)) && (!to || (day(a) && day(a) <= to)));
  async function confirmRemove(auction: Auction) {
    try { await api(`/api/staff/auctions/${auction.id}`, "DELETE"); toast.success("Rascunho excluído."); }
    catch (e) { toast.error(errorText(e)); }
    void reload();
  }
  return <main className="staff-shell">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><h1>Leilões</h1><p className="text-sm text-muted-foreground">Crie, programe e acompanhe os leilões publicados pelo robô no WhatsApp.</p></div>
      <Button asChild><Link href="/equipe/leiloes/novo"><Plus/> Novo leilão</Link></Button>
    </div>
    <ErrorBox>{error}</ErrorBox>
    {!data ? (!error && <Loading/>) : data.auctions.length === 0 ? <Empty className="mt-6 border border-dashed">
      <EmptyHeader><EmptyMedia variant="icon"><Gavel/></EmptyMedia><EmptyTitle>Nenhum leilão cadastrado</EmptyTitle><EmptyDescription>Crie o primeiro leilão, adicione as cartas e programe a publicação no grupo.</EmptyDescription></EmptyHeader>
      <EmptyContent><Button asChild><Link href="/equipe/leiloes/novo"><Plus/> Novo leilão</Link></Button></EmptyContent>
    </Empty> : <>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <Field label="Nome" htmlFor="filter-name"><div className="relative"><Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"/><Input id="filter-name" value={name} onChange={e => setName(e.target.value)} placeholder="Buscar pelo nome" className="bg-white pl-8"/></div></Field>
        <Field label="Status" htmlFor="filter-status"><Pick id="filter-status" value={status} onChange={setStatus} options={STATUSES}/></Field>
        <Field label="De" htmlFor="filter-from"><DatePicker id="filter-from" value={from} onChange={setFrom} clearable/></Field>
        <Field label="Até" htmlFor="filter-to"><DatePicker id="filter-to" value={to} onChange={setTo} min={from || undefined} clearable/></Field>
      </div>
      {rows.length === 0 && <p className="mt-4 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhum leilão com esses filtros. {filtering && <button className="font-semibold text-primary underline" onClick={() => { setName(""); setStatus("all"); setFrom(""); setTo(""); }}>Limpar filtros</button>}</p>}
      {SECTIONS.map(([title, statuses]) => {
        const items = rows.filter(a => statuses.includes(a.status));
        return items.length === 0 ? null : <section key={title} className="mt-8" aria-label={title}>
          <div className="mb-3 flex items-baseline justify-between gap-3"><h2 className="text-lg font-semibold">{title}</h2><span className="text-sm text-muted-foreground tabular-nums">{items.length} {items.length === 1 ? "leilão" : "leilões"}</span></div>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.map(a => <AuctionCard key={a.id} auction={a} onRemove={() => setRemove(a)}/>)}</ul>
        </section>;
      })}
    </>}
    <Confirm open={Boolean(remove)} onOpenChange={open => { if (!open) setRemove(null); }} destructive title="Excluir este rascunho?" action="Excluir rascunho"
      description={<>O leilão <b>{remove?.name}</b> e as cartas cadastradas nele serão apagados. Não dá para desfazer.</>}
      onConfirm={() => { if (remove) void confirmRemove(remove); setRemove(null); }}/>
  </main>;
}
