"use client";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { CalendarDays, Gavel, Plus, Search, SearchX, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/auction";
import { formatDateTime, spParts } from "@/lib/time";
import { DatePicker } from "../date-picker";
import { CardArrow, CoverPill, EmptyState, MediaCard, Page, PageHeader, Reveal, Surface } from "../panel-kit";
import { Confirm, ErrorBox, Field, Loading, Pick, api, errorText, statusLabel, statusTone, useLoad } from "../panel-ui";

type Auction = { id: string; name: string; status: string; starts_at: number | null; created_at: number; subject: string | null; cover: string | null; cards: number; sold: number; total_cents: number };
const STATUSES = [["all", "Todos os status"], ["draft", "Rascunho"], ["scheduled", "Programado"], ["running", "Em andamento"], ["finished", "Finalizado"], ["cancelled", "Cancelado"]] as const;
/** The list is split by where each auction is in its life. */
const SECTIONS: [string, string[]][] = [["Em andamento e programados", ["running", "scheduled"]], ["Rascunhos", ["draft"]], ["Edições anteriores", ["finished", "cancelled"]]];

function AuctionCard({ auction: a, onRemove }: { auction: Auction; onRemove: () => void }) {
  const draft = a.status === "draft", href = draft ? `/equipe/leiloes/${a.id}/editar` : `/equipe/leiloes/${a.id}`, action = draft ? "Editar rascunho" : "Visualizar";
  // Results only mean something once the auction is being (or was) disputed.
  const disputed = a.status === "running" || a.status === "finished", share = disputed && a.cards ? Math.round(a.sold / a.cards * 100) : 0;
  return <MediaCard className="focus-within:ring-2 focus-within:ring-ring"
    image={{ src: a.cover, alt: "", dimmed: a.status === "cancelled" }} placeholder={<><Gavel className="size-7"/> Sem imagem de spoiler</>}
    pill={<CoverPill tone={statusTone(a.status)}>{statusLabel(a.status)}</CoverPill>} title={a.name}
    meta={<>
      <span className="flex items-center gap-1.5"><CalendarDays className="size-3.5"/> {a.starts_at ? formatDateTime(a.starts_at).replace(", ", " · ") : "Sem data"}</span>
      {a.subject && <span className="flex min-w-0 items-center gap-1.5"><Users className="size-3.5 shrink-0"/> <span className="truncate">{a.subject}</span></span>}
    </>}
    figures={[
      { label: "Cartas", value: a.cards }, { label: "Arrematadas", value: draft || a.status === "scheduled" ? "—" : a.sold },
      { label: "Arrecadado", value: a.total_cents ? formatMoney(a.total_cents) : "—", end: true, muted: !a.total_cents },
    ]}
    footer={<>
      {/* The stretched link makes the whole card open the auction; the delete button sits above it. */}
      <Link href={href} aria-label={`${action}: ${a.name}`} className="font-semibold text-primary outline-none after:absolute after:inset-0">{action}</Link>
      <span className="flex items-center gap-1">
        {draft && <Button variant="ghost" size="sm" className="relative z-20" onClick={onRemove}><Trash2/> Excluir</Button>}
        <CardArrow/>
      </span>
    </>}>
    {disputed && <div className="grid gap-1.5" aria-hidden="true">
      <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${share}%` }}/></div>
      <p className="text-xs text-muted-foreground tabular-nums">{share}% das cartas arrematadas</p>
    </div>}
  </MediaCard>;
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
  return <Page>
    <PageHeader title="Leilões" description="Crie, programe e acompanhe os leilões publicados pelo robô no WhatsApp.">
      <Button asChild><Link href="/equipe/leiloes/novo"><Plus/> Novo leilão</Link></Button>
    </PageHeader>
    <ErrorBox>{error}</ErrorBox>
    {!data ? (!error && <Loading/>) : data.auctions.length === 0 ? <EmptyState icon={Gavel} title="Nenhum leilão cadastrado" description="Crie o primeiro leilão, adicione as cartas e programe a publicação no grupo.">
      <Button asChild><Link href="/equipe/leiloes/novo"><Plus/> Novo leilão</Link></Button>
    </EmptyState> : <>
      <Reveal delay={0.05}>
        <Surface aria-label="Filtros" bodyClassName="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <Field label="Nome" htmlFor="filter-name"><div className="relative"><Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"/><Input id="filter-name" value={name} onChange={e => setName(e.target.value)} placeholder="Buscar pelo nome" className="pl-8"/></div></Field>
          <Field label="Status" htmlFor="filter-status"><Pick id="filter-status" value={status} onChange={setStatus} options={STATUSES}/></Field>
          <Field label="De" htmlFor="filter-from"><DatePicker id="filter-from" value={from} onChange={setFrom} clearable/></Field>
          <Field label="Até" htmlFor="filter-to"><DatePicker id="filter-to" value={to} onChange={setTo} min={from || undefined} clearable/></Field>
        </Surface>
      </Reveal>
      {rows.length === 0 && <EmptyState icon={SearchX} title="Nenhum leilão com esses filtros.">
        {filtering && <Button variant="outline" onClick={() => { setName(""); setStatus("all"); setFrom(""); setTo(""); }}>Limpar filtros</Button>}
      </EmptyState>}
      {SECTIONS.map(([title, statuses]) => {
        const items = rows.filter(a => statuses.includes(a.status));
        return items.length === 0 ? null : <section key={title} className="mt-2" aria-label={title}>
          <div className="mb-3 flex items-baseline justify-between gap-3"><h2 className="panel-display text-lg font-semibold">{title}</h2><span className="text-sm text-muted-foreground tabular-nums">{items.length} {items.length === 1 ? "leilão" : "leilões"}</span></div>
          <ul className="panel-focus grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.map(a => <AuctionCard key={a.id} auction={a} onRemove={() => setRemove(a)}/>)}</ul>
        </section>;
      })}
    </>}
    <Confirm open={Boolean(remove)} onOpenChange={open => { if (!open) setRemove(null); }} destructive title="Excluir este rascunho?" action="Excluir rascunho"
      description={<>O leilão <b>{remove?.name}</b> e as cartas cadastradas nele serão apagados. Não dá para desfazer.</>}
      onConfirm={() => { if (remove) void confirmRemove(remove); setRemove(null); }}/>
  </Page>;
}
