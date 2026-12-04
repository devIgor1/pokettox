"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, CalendarClock, Copy, FileDown, FileUp, GripVertical, Layers, LoaderCircle, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { IMPORT_TEMPLATE, importCards } from "@/lib/auction-import";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  CARD_CONDITIONS, CARD_GRADERS, CARD_KINDS, CARD_LANGUAGES, DEFAULT_PAYMENT_DAYS, bidOptions, cardLabel, cardProblem, cardState, cardTitle, formatMoney, formatPercent, gradeError, parseMoney, parsePercent, referenceName, suggestedIncrement, type CardData,
} from "@/lib/auction";
import { DEFAULT_END_TIME, spParts } from "@/lib/time";
import { cn } from "@/lib/utils";
import { DatePicker, dayText } from "../date-picker";
import { CoverPill, EmptyState, MediaCard, Page, PageHeader, Surface } from "../panel-kit";
import { Confirm, ErrorBox, Field, Loading, Pick, Thumb, UploadButton, api, errorText, groupOptions, useLoad, type Group } from "../panel-ui";

type Card = Required<{ [K in keyof CardData]: NonNullable<CardData[K]> | null }> & { id: string; name: string; language: string; kind: string };
type Form = { name: string; groupJid: string; date: string; time: string; endTime: string; paymentDays: number; spoilers: string[]; cards: Card[]; notifyReminder: boolean; notifyBuyout: boolean; notifyResults: boolean };
type Owner = { id: string; name: string; commission_bps: number };
type Loaded = {
  groups: Group[]; owners: Owner[]; storage: boolean;
  auction?: { id: string; name: string; status: string; chat_jid: string | null; starts_at: number | null; ends_at: number | null; spoilers: string[]; notify_reminder: number; notify_buyout: number; notify_results: number; payment_days: number };
  cards?: { id: string; name: string; number: string | null; language: string; kind: string; condition: string | null; grader: string | null; grade: string | null;
    base_cents: number | null; start_cents: number | null; increment_cents: number | null; front_url: string | null; back_url: string | null; media_url: string | null; owner_id: string | null; commission_bps: number }[];
};
const MAX_SPOILERS = 10, MAX_CARDS = 200;
const NOTICES = [
  ["notifyReminder", "Faltam 30 minutos", "Lembrete enviado meia hora antes do encerramento dos lances."],
  ["notifyBuyout", "Voto no arremate", "Avisa quando alguém vota no valor de arremate de uma carta (uma vez por carta)."],
  ["notifyResults", "Resultado do leilão", "No encerramento, lista cada carta com o valor e quem arrematou, marcando os compradores."],
] as const;
const move = <T,>(list: T[], from: number, to: number) => { const next = [...list]; next.splice(to, 0, ...next.splice(from, 1)); return next; };
const moneyInput = (cents: number | null) => cents ? formatMoney(cents).slice(3) : "";
const OTHER = "Outra", NO_OWNER = "sem-dono", NEW_OWNER = "novo-dono";
const percentInput = (bps: number | null) => bps === null ? "" : formatPercent(bps).slice(0, -1);

/** Add or edit one card. Raw cards have a condition; graded ones a grader and a grade instead. */
function CardDialog({ card, storage, owners, onOwner, onSave, onClose }: { card: Card; storage: boolean; owners: Owner[]; onOwner: (owner: Owner) => void; onSave: (card: Card) => void; onClose: () => void }) {
  const [c, setC] = useState(card), [error, setError] = useState("");
  const [commission, setCommission] = useState(percentInput(card.ownerId ? card.commissionBps ?? 0 : null));
  const [adding, setAdding] = useState(false), [ownerName, setOwnerName] = useState(""), [ownerCommission, setOwnerCommission] = useState(""), [savingOwner, setSavingOwner] = useState(false);
  const [base, setBase] = useState(moneyInput(card.baseCents)), [start, setStart] = useState(moneyInput(card.startCents)), [raise, setRaise] = useState(moneyInput(card.incrementCents));
  const [otherGrader, setOtherGrader] = useState(Boolean(card.grader) && !CARD_GRADERS.some(g => g === card.grader));
  const set = (patch: Partial<Card>) => setC(current => ({ ...current, ...patch }));
  const baseCents = base.trim() ? parseMoney(base) : null, startCents = start.trim() ? parseMoney(start) : null;
  const suggested = startCents ? suggestedIncrement(startCents) : null, raiseCents = raise.trim() ? parseMoney(raise) : suggested;
  const graded = c.kind === "graded";
  const commissionBps = commission.trim() ? parsePercent(commission) : 0, newOwnerBps = ownerCommission.trim() ? parsePercent(ownerCommission) : 0;
  const percentError = (text: string, bps: number | null) => text.trim() !== "" && bps === null ? "Use um percentual de 0 a 100, como 15 ou 12,5." : null;
  /** Choosing an owner offers that owner's usual commission; it can still be changed for this card. */
  function pickOwner(id: string) {
    if (id === NEW_OWNER) return setAdding(true);
    setAdding(false);
    const owner = owners.find(o => o.id === id);
    set({ ownerId: owner?.id ?? null }); setCommission(owner ? percentInput(owner.commission_bps) : "");
  }
  async function addOwner() {
    if (savingOwner) return;
    if (ownerName.trim().length < 2) return setError("Informe o nome do novo dono.");
    if (newOwnerBps === null) return setError("Corrija a comissão do novo dono.");
    setSavingOwner(true); setError("");
    try {
      const { owner } = await api<{ owner: Owner }>("/api/staff/owners", "POST", { name: ownerName.trim(), commissionBps: newOwnerBps });
      onOwner(owner); set({ ownerId: owner.id }); setCommission(percentInput(owner.commission_bps));
      setAdding(false); setOwnerName(""); setOwnerCommission("");
    } catch (e) { setError(errorText(e)); } finally { setSavingOwner(false); }
  }
  const result: Card = { ...c, name: c.name.trim(), baseCents, startCents, incrementCents: raiseCents, commissionBps: c.ownerId ? commissionBps : 0, condition: graded ? null : c.condition ?? "NM", grader: graded ? c.grader?.trim() || null : null, grade: graded ? c.grade?.trim() || null : null };
  const gradeProblem = graded && result.grader && result.grade ? gradeError(result.grader, result.grade) : null;
  const bad = (text: string, cents: number | null) => text.trim() !== "" && cents === null ? "Use só números, como 50 ou 12,50." : null;
  const problem = cardProblem(result);
  function submit() {
    if (!result.name) return setError("Informe o nome da carta.");
    if (bad(base, baseCents) || bad(start, startCents) || bad(raise, raise.trim() ? parseMoney(raise) : 1) || gradeProblem || (c.ownerId && commissionBps === null)) return setError("Corrija os campos marcados.");
    if (adding) return setError("Conclua o cadastro do novo dono (ou cancele) antes de salvar a carta.");
    onSave(result);
  }
  const photos = [["frontUrl", "Frente", false], ["backUrl", "Verso (opcional)", false], ["mediaUrl", "Mídia extra (opcional)", true]] as const;
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>{card.name ? "Editar carta" : "Adicionar carta"}</DialogTitle><DialogDescription>A carta pode ser salva incompleta no rascunho; para programar o leilão ela precisa estar completa.</DialogDescription></DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome" htmlFor="card-name" className="sm:col-span-2"><Input id="card-name" value={c.name} maxLength={150} onChange={e => set({ name: e.target.value })} placeholder="Charizard ex" autoComplete="off"/></Field>
        <Field label="Numeração" htmlFor="card-number"><Input id="card-number" value={c.number ?? ""} maxLength={40} onChange={e => set({ number: e.target.value })} placeholder="223/197" autoComplete="off"/></Field>
        <Field label="Idioma" htmlFor="card-language"><Pick id="card-language" value={c.language} onChange={language => set({ language })} options={CARD_LANGUAGES.map(([code, label]) => [code, `${code} · ${label}`] as const)}/></Field>
        <Field label="Tipo de carta" className="sm:col-span-2">
          <div className="grid grid-cols-2 gap-1 rounded-xl border bg-muted/60 p-1" role="radiogroup" aria-label="Tipo de carta">
            {CARD_KINDS.map(([kind, label]) => <button key={kind} type="button" role="radio" aria-checked={c.kind === kind} onClick={() => set({ kind })}
              className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors", c.kind === kind ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}>{label}</button>)}
          </div>
        </Field>
        {!graded ? <Field label="Condição" htmlFor="card-condition" className="sm:col-span-2">
          <Pick id="card-condition" value={c.condition ?? "NM"} onChange={condition => set({ condition })} options={CARD_CONDITIONS.map(([code, label]) => [code, `${code} · ${label}`] as const)}/>
        </Field> : <>
          <Field label="Graduadora" htmlFor="card-grader">
            <Pick id="card-grader" value={otherGrader ? OTHER : c.grader ?? ""} placeholder="Escolha" options={[...CARD_GRADERS, OTHER].map(g => [g, g] as const)}
              onChange={grader => { setOtherGrader(grader === OTHER); set({ grader: grader === OTHER ? "" : grader }); }}/>
            {otherGrader && <Input value={c.grader ?? ""} maxLength={40} onChange={e => set({ grader: e.target.value })} placeholder="Nome da graduadora" aria-label="Nome da graduadora" autoComplete="off"/>}
          </Field>
          <Field label="Nota" htmlFor="card-grade" error={gradeProblem} hint="Aceita meio ponto conforme a graduadora, como 9,5.">
            <Input id="card-grade" value={c.grade ?? ""} maxLength={5} inputMode="decimal" onChange={e => set({ grade: e.target.value })} placeholder="9,5" autoComplete="off" aria-invalid={Boolean(gradeProblem)}/>
          </Field>
        </>}
        <Field label={`Valor base (${referenceName(c.kind)})`} htmlFor="card-base" error={bad(base, baseCents)}><Input id="card-base" value={base} onChange={e => setBase(e.target.value)} inputMode="decimal" placeholder="120" autoComplete="off"/></Field>
        <Field label="Valor inicial" htmlFor="card-start" error={bad(start, startCents)}><Input id="card-start" value={start} onChange={e => setStart(e.target.value)} inputMode="decimal" placeholder="50" autoComplete="off"/></Field>
        <Field label="Incremento por lance" htmlFor="card-raise" className="sm:col-span-2" error={bad(raise, raise.trim() ? parseMoney(raise) : 1)}
          hint={raise.trim() ? "Valor definido por você." : suggested ? `Automático: ${formatMoney(suggested)}. Digite para mudar.` : "Deixe em branco para o valor automático."}>
          <Input id="card-raise" value={raise} onChange={e => setRaise(e.target.value)} inputMode="decimal" placeholder={suggested ? formatMoney(suggested).slice(3) : "automático"} autoComplete="off"/>
        </Field>
        <Field label="Dono da carta" htmlFor="card-owner" hint="De quem é a carta: um dos sócios ou quem deixou em consignação.">
          <Pick id="card-owner" value={adding ? NEW_OWNER : c.ownerId ?? NO_OWNER} onChange={pickOwner}
            options={[[NO_OWNER, "Não informado"], ...owners.map(o => [o.id, o.name] as const), [NEW_OWNER, "＋ Adicionar novo dono"]]}/>
        </Field>
        <Field label="Comissão da loja (%)" htmlFor="card-commission" error={c.ownerId ? percentError(commission, commissionBps) : null}
          hint={c.ownerId ? "Parte do valor de venda que fica com a loja nesta carta. Use 0 para cartas dos sócios." : "Escolha o dono para informar a comissão."}>
          <Input id="card-commission" value={c.ownerId ? commission : ""} onChange={e => setCommission(e.target.value)} disabled={!c.ownerId} inputMode="decimal" placeholder="0" autoComplete="off" aria-invalid={Boolean(c.ownerId && percentError(commission, commissionBps))}/>
        </Field>
        {adding && <div className="grid gap-3 rounded-xl border bg-muted/60 p-3 sm:col-span-2 sm:grid-cols-[minmax(0,1fr)_9rem_auto] sm:items-end">
          <Field label="Nome do novo dono" htmlFor="owner-name"><Input id="owner-name" value={ownerName} maxLength={80} onChange={e => setOwnerName(e.target.value)} placeholder="Nome de quem é dono das cartas" autoComplete="off" autoFocus/></Field>
          <Field label="Comissão usual (%)" htmlFor="owner-commission" error={percentError(ownerCommission, newOwnerBps)}><Input id="owner-commission" value={ownerCommission} onChange={e => setOwnerCommission(e.target.value)} inputMode="decimal" placeholder="0" autoComplete="off"/></Field>
          <span className="flex gap-2"><Button type="button" variant="outline" onClick={() => setAdding(false)} disabled={savingOwner}>Cancelar</Button>
            <Button type="button" onClick={addOwner} disabled={savingOwner}>{savingOwner ? <LoaderCircle className="animate-spin"/> : <Plus/>} Cadastrar</Button></span>
        </div>}
        <div className="grid gap-2 sm:col-span-2">
          <span className="text-sm font-semibold">Imagens</span>
          {!storage && <p className="text-xs text-muted-foreground">Para enviar fotos, falta configurar o armazenamento de arquivos (Vercel Blob). Veja OPERACAO.md.</p>}
          <div className="grid grid-cols-3 gap-3">
            {photos.map(([key, label, video]) => <div key={key} className="grid justify-items-center gap-1.5">
              {c[key] ? <Thumb url={c[key]!} alt={label} onRemove={() => set({ [key]: null })} className="size-28"/>
                : <UploadButton folder="cartas" label="Enviar" video={video} disabled={!storage} className="size-28 min-h-0" onStored={url => set({ [key]: url })} onError={setError}/>}
              <span className="text-center text-xs text-muted-foreground">{label}</span>
            </div>)}
          </div>
        </div>
        <div className="rounded-xl border bg-muted/60 p-3 sm:col-span-2" aria-live="polite">
          <p className="text-xs font-semibold text-muted-foreground">Enquete no grupo</p>
          {problem ? <p className="text-sm text-muted-foreground">Falta para publicar: {problem}.</p> : <>
            <p className="text-sm font-semibold">{cardTitle(result)}</p>
            <ol className="mt-1 list-decimal pl-5 text-sm">{bidOptions(startCents!, raiseCents!).map(o => <li key={o}>{o}</li>)}</ol>
          </>}
        </div>
      </div>
      <ErrorBox>{error}</ErrorBox>
      <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={submit}>Salvar carta</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

const blankCard = (): Card => ({ id: crypto.randomUUID(), name: "", number: "", language: "PT", kind: "raw", condition: "NM", grader: null, grade: null, baseCents: null, startCents: null, incrementCents: null, frontUrl: null, backUrl: null, mediaUrl: null, ownerId: null, commissionBps: 0 });

function EditorForm({ id, initial, groups, storage, owners: loadedOwners }: { id?: string; initial: Form; groups: Group[]; storage: boolean; owners: Owner[] }) {
  const router = useRouter(), [owners, setOwners] = useState(loadedOwners);
  const addOwner = (owner: Owner) => setOwners(list => list.some(o => o.id === owner.id) ? list : [...list, owner].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")));
  const [form, setForm] = useState(initial), [dirty, setDirty] = useState(false), [busy, setBusy] = useState(""), [error, setError] = useState("");
  const [editing, setEditing] = useState<Card | null>(null), [removing, setRemoving] = useState<Card | null>(null), [confirmSchedule, setConfirmSchedule] = useState(false);
  const [drag, setDrag] = useState<{ list: "cards" | "spoilers"; index: number } | null>(null), [today] = useState(() => spParts(Date.now()).date);
  const set = (patch: Partial<Form>) => { setForm(f => ({ ...f, ...patch })); setDirty(true); };
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  /** Drag and drop for both lists: the dragged item takes the place of the one it passes over. */
  const sortable = (list: "cards" | "spoilers", index: number) => ({
    draggable: true,
    onDragStart: () => setDrag({ list, index }), onDragEnd: () => setDrag(null),
    onDragOver: (event: React.DragEvent) => { if (drag?.list === list) event.preventDefault(); },
    onDragEnter: () => {
      if (drag?.list !== list || drag.index === index) return;
      set(list === "cards" ? { cards: move(form.cards, drag.index, index) } : { spoilers: move(form.spoilers, drag.index, index) });
      setDrag({ list, index });
    },
  });
  const incomplete = form.cards.filter(c => cardProblem(c)).length;
  function downloadTemplate() {
    const link = document.createElement("a"), url = URL.createObjectURL(new Blob([IMPORT_TEMPLATE], { type: "text/csv;charset=utf-8" }));
    link.href = url; link.download = "modelo-cartas-leilao.csv"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  /** Adds the cards of a spreadsheet to the end of the list (photos are added afterwards, card by card). */
  async function importFile(file: File | undefined) {
    if (!file) return;
    setError("");
    if (file.size > 1024 * 1024) return setError("A planilha passa de 1 MB. Salve como CSV só com as cartas.");
    const { cards, problems } = importCards(await file.text());
    const room = MAX_CARDS - form.cards.length, added = cards.slice(0, Math.max(0, room));
    // Owners named in the sheet: the ones already registered are matched by name, the others are registered now.
    const known = new Map(owners.map(o => [o.name.trim().toLowerCase(), o])), fresh: string[] = [];
    for (const name of new Set(added.map(c => c.ownerName.trim()).filter(Boolean))) {
      if (known.has(name.toLowerCase())) continue;
      try {
        const { owner, created } = await api<{ owner: Owner; created: boolean }>("/api/staff/owners", "POST", { name, commissionBps: added.find(c => c.ownerName.trim() === name)?.commissionBps ?? 0 });
        known.set(name.toLowerCase(), owner); addOwner(owner);
        if (created) fresh.push(owner.name);
      } catch (e) { problems.push(`Dono "${name}": ${errorText(e)}`); }
    }
    if (added.length) set({ cards: [...form.cards, ...added.map(({ ownerName, commissionBps, ...c }) => {
      const owner = known.get(ownerName.trim().toLowerCase());
      return { ...blankCard(), ...c, ownerId: owner?.id ?? null, commissionBps: owner ? commissionBps ?? owner.commission_bps : 0 };
    })] });
    if (fresh.length) toast.success(fresh.length === 1 ? `Dono cadastrado: ${fresh[0]}.` : `${fresh.length} donos cadastrados: ${fresh.join(", ")}.`);
    if (cards.length > added.length) problems.push(`O leilão aceita até ${MAX_CARDS} cartas; ${cards.length - added.length} ficaram de fora.`);
    if (added.length) toast.success(added.length === 1 ? "1 carta importada. Falta enviar a foto." : `${added.length} cartas importadas. Falta enviar as fotos.`);
    if (problems.length) setError(`Importação: ${problems.slice(0, 6).join(" ")}${problems.length > 6 ? ` E mais ${problems.length - 6} linhas com problema.` : ""}`);
  }
  const groupName = groups.find(g => g.jid === form.groupJid)?.subject;

  async function save() {
    const saved = await api<{ id: string }>("/api/staff/auctions", "POST", { ...form, id, groupJid: form.groupJid || null });
    setDirty(false);
    return saved.id;
  }
  async function saveDraft() {
    if (busy) return;
    setBusy("draft"); setError("");
    try {
      const savedId = await save();
      toast.success("Rascunho salvo.");
      if (!id) router.replace(`/equipe/leiloes/${savedId}/editar`);
    } catch (e) { setError(errorText(e)); } finally { setBusy(""); }
  }
  async function schedule() {
    if (busy) return;
    setBusy("schedule"); setError("");
    let savedId = id;
    try {
      savedId = await save();
      await api(`/api/staff/auctions/${savedId}/schedule`, "POST");
      toast.success("Leilão programado.");
      router.push(`/equipe/leiloes/${savedId}`);
    } catch (e) {
      setError(errorText(e)); setBusy("");
      if (!id && savedId) router.replace(`/equipe/leiloes/${savedId}/editar`); // saved, but not scheduled
    }
  }

  return <Page>
    <PageHeader back={{ href: "/equipe/leiloes", label: "Voltar aos leilões" }} title={id ? "Editar leilão" : "Novo leilão"}/>

    <Surface title="Informações gerais" aria-label="Informações gerais" bodyClassName="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Nome do leilão" htmlFor="auction-name" className="sm:col-span-2"><Input id="auction-name" value={form.name} maxLength={120} onChange={e => set({ name: e.target.value })} placeholder="Leilão de quinta" autoComplete="off"/></Field>
        <Field label="Grupo do WhatsApp" htmlFor="auction-group" className="sm:col-span-2" error={groups.length ? null : "O robô ainda não está em nenhum grupo. Adicione o número dele ao grupo do leilão."}>
          <Pick id="auction-group" value={form.groupJid} onChange={groupJid => set({ groupJid })} options={groupOptions(groups)} placeholder="Escolha o grupo"/>
        </Field>
        <Field label="Data" htmlFor="auction-date"><DatePicker id="auction-date" value={form.date} min={today} onChange={date => set({ date })}/></Field>
        <Field label="Horário da publicação" htmlFor="auction-time"><Input id="auction-time" type="time" value={form.time} onChange={e => set({ time: e.target.value })}/></Field>
        <Field label="Encerramento dos lances" htmlFor="auction-end" className="sm:col-span-2" hint="No mesmo dia da publicação, horário de Brasília. Votos depois desse horário não contam.">
          <Input id="auction-end" type="time" value={form.endTime} onChange={e => set({ endTime: e.target.value || DEFAULT_END_TIME })}/>
        </Field>
        <Field label="Prazo de pagamento (dias)" htmlFor="auction-payment" className="sm:col-span-2" hint="Dias que quem arrematou tem para pagar, contados do encerramento. A data limite aparece no cofre do cliente."
          error={form.paymentDays >= 1 && form.paymentDays <= 90 ? null : "Informe um prazo de 1 a 90 dias."}>
          <Input id="auction-payment" type="number" min={1} max={90} step={1} inputMode="numeric" value={form.paymentDays || ""} onChange={e => set({ paymentDays: Math.trunc(Number(e.target.value)) || 0 })} className="sm:max-w-40"/>
        </Field>
      </div>
      <div className="grid gap-2 border-t pt-5">
        <span className="text-[0.8125rem] font-semibold">Imagens de spoiler ({form.spoilers.length} de {MAX_SPOILERS})</span>
        <p className="text-xs text-muted-foreground">São publicadas no grupo antes das cartas, nesta ordem. Arraste para reordenar.</p>
        {!storage && <p className="text-xs text-muted-foreground">Para enviar imagens, falta configurar o armazenamento de arquivos (Vercel Blob). Veja OPERACAO.md.</p>}
        <ul className="flex flex-wrap gap-3">
          {form.spoilers.map((url, i) => <li key={url} {...sortable("spoilers", i)} className={cn("grid cursor-grab justify-items-center gap-1", drag?.list === "spoilers" && drag.index === i && "opacity-40")}>
            <Thumb url={url} alt={`Spoiler ${i + 1}`} onRemove={() => set({ spoilers: form.spoilers.filter(u => u !== url) })}/>
            <span className="flex gap-0.5">
              <Button type="button" variant="ghost" size="icon-xs" disabled={i === 0} onClick={() => set({ spoilers: move(form.spoilers, i, i - 1) })} aria-label={`Mover o spoiler ${i + 1} para antes`}><ArrowUp className="-rotate-90"/></Button>
              <Button type="button" variant="ghost" size="icon-xs" disabled={i === form.spoilers.length - 1} onClick={() => set({ spoilers: move(form.spoilers, i, i + 1) })} aria-label={`Mover o spoiler ${i + 1} para depois`}><ArrowDown className="-rotate-90"/></Button>
            </span>
          </li>)}
          {form.spoilers.length < MAX_SPOILERS && <li><UploadButton folder="leiloes" label="Adicionar" multiple disabled={!storage} className="size-24 min-h-0"
            onStored={url => { setForm(f => f.spoilers.length < MAX_SPOILERS ? { ...f, spoilers: [...f.spoilers, url] } : f); setDirty(true); }} onError={setError}/></li>}
        </ul>
      </div>
    </Surface>

    <Surface title="Avisos automáticos no grupo" note="Mensagens que o robô envia sozinho durante o leilão." aria-label="Avisos automáticos no grupo" bodyClassName="grid gap-2.5 sm:grid-cols-3">
      {NOTICES.map(([key, label, hint]) => <label key={key} className="flex cursor-pointer items-start gap-2.5 rounded-xl border p-3.5 text-sm transition-colors hover:bg-muted/50 has-data-[state=checked]:border-primary/40 has-data-[state=checked]:bg-primary/5">
        <Checkbox className="mt-0.5" checked={form[key]} onCheckedChange={checked => set({ [key]: checked === true })}/>
        <span><span className="font-medium">{label}</span><span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{hint}</span></span>
      </label>)}
    </Surface>

    <Surface title={`Cartas (${form.cards.length})`} note="A numeração é a ordem de publicação no WhatsApp. Arraste os cards ou use as setas para reordenar." aria-label="Cartas"
      actions={<>
        <Button variant="ghost" onClick={downloadTemplate}><FileDown/> Modelo de planilha</Button>
        <Button variant="outline" asChild><label className="cursor-pointer"><FileUp/> Importar planilha<input type="file" accept=".csv,text/csv" className="sr-only" onChange={e => { void importFile(e.target.files?.[0]); e.target.value = ""; }}/></label></Button>
        <Button onClick={() => setEditing(blankCard())}><Plus/> Adicionar carta</Button>
      </>}>
      {form.cards.length === 0 ? <EmptyState inset icon={Layers} title="Nenhuma carta cadastrada." description={<>Use <b>Adicionar carta</b> para começar.</>}/> : <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {form.cards.map((card, i) => {
          const problem = cardProblem(card), label = card.name || "carta";
          return <MediaCard key={card.id} dense {...sortable("cards", i)} className={cn("cursor-grab", drag?.list === "cards" && drag.index === i && "opacity-40")}
            index={<><GripVertical className="size-3.5 text-white/60" aria-hidden="true"/>{i + 1}</>}
            image={{ src: card.frontUrl, alt: `Frente de ${label}`, fit: "contain" }} placeholder="Sem foto"
            pill={problem ? <CoverPill tone="live" pulse={false}>Incompleta</CoverPill> : undefined}
            title={card.name || "Carta sem nome"} meta={[card.number && `nº ${card.number}`, card.language, cardState(card), card.ownerId && owners.find(o => o.id === card.ownerId)?.name].filter(Boolean).join(" · ")}
            figures={[
              { label: "Inicial", value: card.startCents ? formatMoney(card.startCents) : "—", muted: !card.startCents },
              { label: "Incremento", value: card.incrementCents ? `+${formatMoney(card.incrementCents)}` : "—", muted: !card.incrementCents },
              { label: referenceName(card.kind), value: card.baseCents ? formatMoney(card.baseCents) : "—", end: true, muted: !card.baseCents },
            ]}
            footer={<>
              <span className="flex">
                <Button variant="ghost" size="icon-sm" disabled={i === 0} onClick={() => set({ cards: move(form.cards, i, i - 1) })} aria-label={`Mover ${label} para antes`} title="Mover para antes"><ArrowUp className="-rotate-90"/></Button>
                <Button variant="ghost" size="icon-sm" disabled={i === form.cards.length - 1} onClick={() => set({ cards: move(form.cards, i, i + 1) })} aria-label={`Mover ${label} para depois`} title="Mover para depois"><ArrowDown className="-rotate-90"/></Button>
              </span>
              <span className="flex">
                <Button variant="ghost" size="icon-sm" onClick={() => setEditing(card)} aria-label={`Editar ${label}`} title="Editar"><Pencil/></Button>
                <Button variant="ghost" size="icon-sm" onClick={() => set({ cards: [...form.cards.slice(0, i + 1), { ...card, id: crypto.randomUUID() }, ...form.cards.slice(i + 1)] })} aria-label={`Duplicar ${label}`} title="Duplicar"><Copy/></Button>
                <Button variant="ghost" size="icon-sm" onClick={() => setRemoving(card)} aria-label={`Remover ${label}`} title="Remover"><Trash2/></Button>
              </span>
            </>}>
            {problem && <p className="text-xs font-medium text-amber-700 dark:text-amber-300">Falta: {problem}.</p>}
          </MediaCard>;
        })}
      </ol>}
    </Surface>

    <ErrorBox>{error}</ErrorBox>
    {/* Closing row of the form: what state the draft is in, and the two ways to finish. */}
    <div className="panel-surface flex flex-wrap items-center justify-end gap-2 px-4 py-3">
      <span className="mr-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="flex items-center gap-2 text-muted-foreground"><span className={cn("size-2 rounded-full", dirty ? "bg-amber-500" : id ? "bg-emerald-500" : "bg-muted-foreground/50")} aria-hidden="true"/>{dirty ? "Há alterações não salvas" : id ? "Rascunho salvo" : "Novo rascunho"}</span>
        {incomplete > 0 && <span className="text-amber-700 dark:text-amber-300">{incomplete === 1 ? "1 carta incompleta" : `${incomplete} cartas incompletas`}: complete antes de programar.</span>}
      </span>
      <Button variant="outline" disabled={Boolean(busy) || !form.name.trim()} onClick={saveDraft}><Save/> {busy === "draft" ? "Salvando…" : "Salvar rascunho"}</Button>
      <Button disabled={Boolean(busy) || !form.name.trim()} onClick={() => setConfirmSchedule(true)}><CalendarClock/> {busy === "schedule" ? "Programando…" : "Programar publicação"}</Button>
    </div>

    {editing && <CardDialog key={editing.id} card={editing} storage={storage} owners={owners} onOwner={addOwner} onClose={() => setEditing(null)}
      onSave={card => { set({ cards: form.cards.some(c => c.id === card.id) ? form.cards.map(c => c.id === card.id ? card : c) : [...form.cards, card] }); setEditing(null); }}/>}
    <Confirm open={Boolean(removing)} onOpenChange={open => { if (!open) setRemoving(null); }} destructive title="Remover esta carta?" action="Remover carta"
      description={<>A carta <b>{removing ? cardLabel(removing) || "sem nome" : ""}</b> sai do leilão. A alteração vale quando o rascunho for salvo.</>}
      onConfirm={() => { if (removing) set({ cards: form.cards.filter(c => c.id !== removing.id) }); setRemoving(null); }}/>
    <Confirm open={confirmSchedule} onOpenChange={setConfirmSchedule} title="Programar a publicação?" action="Programar" onConfirm={schedule}
      description={<>O robô publicará {form.spoilers.length ? `${form.spoilers.length} spoiler(s) e ` : ""}<b>{form.cards.length} carta(s)</b> em <b>{groupName ?? "grupo não escolhido"}</b> no dia {form.date ? dayText(form.date) : "(sem data)"} às {form.time || "(sem horário)"}, e encerrará os lances às {form.endTime}. Até a publicação começar, dá para voltar ao rascunho.</>}/>
  </Page>;
}

/** Create (no id) or edit a draft auction. Auctions that left the draft status are only shown, not edited. */
export default function AuctionEditor({ id }: { id?: string }) {
  const { data, error } = useLoad<Loaded>(id ? `/api/staff/auctions/${id}` : "/api/staff/auctions");
  const back = { href: "/equipe/leiloes", label: "Voltar aos leilões" };
  if (!data) return <Page><PageHeader back={back} title={id ? "Editar leilão" : "Novo leilão"}/>{error ? <ErrorBox>{error}</ErrorBox> : <Loading/>}</Page>;
  const auction = id ? data.auction : undefined;
  if (auction && auction.status !== "draft") return <Page>
    <PageHeader back={back} title={auction.name} description="Este leilão já saiu do rascunho e não pode mais ser editado aqui."/>
    <Button asChild className="justify-self-start"><Link href={`/equipe/leiloes/${auction.id}`}>Abrir o leilão</Link></Button>
  </Page>;
  const start = auction?.starts_at ? spParts(auction.starts_at) : { date: auction?.ends_at ? spParts(auction.ends_at).date : "", time: "" };
  const initial: Form = {
    name: auction?.name ?? "", groupJid: auction?.chat_jid ?? (data.groups.length === 1 ? data.groups[0].jid : ""),
    date: start.date, time: start.time, endTime: auction?.ends_at ? spParts(auction.ends_at).time : DEFAULT_END_TIME, paymentDays: auction?.payment_days ?? DEFAULT_PAYMENT_DAYS, spoilers: auction?.spoilers ?? [],
    notifyReminder: auction ? auction.notify_reminder === 1 : true, notifyBuyout: auction ? auction.notify_buyout === 1 : true, notifyResults: auction ? auction.notify_results === 1 : true,
    cards: (id ? data.cards ?? [] : []).map(c => ({
      id: c.id, name: c.name, number: c.number ?? "", language: c.language, kind: c.kind, condition: c.condition, grader: c.grader, grade: c.grade,
      baseCents: c.base_cents, startCents: c.start_cents, incrementCents: c.increment_cents, frontUrl: c.front_url, backUrl: c.back_url, mediaUrl: c.media_url, ownerId: c.owner_id, commissionBps: c.commission_bps,
    })),
  };
  return <EditorForm key={id ?? "new"} id={id} initial={initial} groups={data.groups} storage={data.storage} owners={data.owners ?? []}/>;
}
