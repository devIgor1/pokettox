"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowLeft, ArrowUp, CalendarClock, Copy, FileDown, FileUp, GripVertical, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { IMPORT_TEMPLATE, importCards } from "@/lib/auction-import";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  CARD_CONDITIONS, CARD_GRADERS, CARD_KINDS, CARD_LANGUAGES, bidOptions, cardLabel, cardProblem, cardState, cardTitle, formatMoney, gradeError, parseMoney, suggestedIncrement, type CardData,
} from "@/lib/auction";
import { DEFAULT_END_TIME, spParts } from "@/lib/time";
import { cn } from "@/lib/utils";
import { DatePicker, dayText } from "../date-picker";
import { Confirm, ErrorBox, Field, Loading, Pick, Thumb, UploadButton, api, errorText, groupOptions, useLoad, type Group } from "../panel-ui";

type Card = Required<{ [K in keyof CardData]: NonNullable<CardData[K]> | null }> & { id: string; name: string; language: string; kind: string };
type Form = { name: string; groupJid: string; date: string; time: string; endTime: string; spoilers: string[]; cards: Card[]; notifyReminder: boolean; notifyBuyout: boolean; notifyResults: boolean };
type Loaded = {
  groups: Group[]; storage: boolean;
  auction?: { id: string; name: string; status: string; chat_jid: string | null; starts_at: number | null; ends_at: number | null; spoilers: string[]; notify_reminder: number; notify_buyout: number; notify_results: number };
  cards?: { id: string; name: string; number: string | null; collection: string | null; language: string; kind: string; condition: string | null; grader: string | null; grade: string | null;
    base_cents: number | null; start_cents: number | null; increment_cents: number | null; front_url: string | null; back_url: string | null; media_url: string | null }[];
};
const MAX_SPOILERS = 10, MAX_CARDS = 200;
const NOTICES = [
  ["notifyReminder", "Faltam 30 minutos", "Lembrete enviado meia hora antes do encerramento dos lances."],
  ["notifyBuyout", "Voto no arremate", "Avisa quando alguém vota no valor de arremate de uma carta (uma vez por carta)."],
  ["notifyResults", "Resultado do leilão", "No encerramento, lista cada carta com o valor e quem arrematou, marcando os compradores."],
] as const;
const move = <T,>(list: T[], from: number, to: number) => { const next = [...list]; next.splice(to, 0, ...next.splice(from, 1)); return next; };
const moneyInput = (cents: number | null) => cents ? formatMoney(cents).slice(3) : "";
const OTHER = "Outra";

/** Add or edit one card. Raw cards have a condition; graded ones a grader and a grade instead. */
function CardDialog({ card, storage, onSave, onClose }: { card: Card; storage: boolean; onSave: (card: Card) => void; onClose: () => void }) {
  const [c, setC] = useState(card), [error, setError] = useState("");
  const [base, setBase] = useState(moneyInput(card.baseCents)), [start, setStart] = useState(moneyInput(card.startCents)), [raise, setRaise] = useState(moneyInput(card.incrementCents));
  const [otherGrader, setOtherGrader] = useState(Boolean(card.grader) && !CARD_GRADERS.some(g => g === card.grader));
  const set = (patch: Partial<Card>) => setC(current => ({ ...current, ...patch }));
  const baseCents = base.trim() ? parseMoney(base) : null, startCents = start.trim() ? parseMoney(start) : null;
  const suggested = startCents ? suggestedIncrement(startCents) : null, raiseCents = raise.trim() ? parseMoney(raise) : suggested;
  const graded = c.kind === "graded";
  const result: Card = { ...c, name: c.name.trim(), baseCents, startCents, incrementCents: raiseCents, condition: graded ? null : c.condition ?? "NM", grader: graded ? c.grader?.trim() || null : null, grade: graded ? c.grade?.trim() || null : null };
  const gradeProblem = graded && result.grader && result.grade ? gradeError(result.grader, result.grade) : null;
  const bad = (text: string, cents: number | null) => text.trim() !== "" && cents === null ? "Use só números, como 50 ou 12,50." : null;
  const problem = cardProblem(result);
  function submit() {
    if (!result.name) return setError("Informe o nome da carta.");
    if (bad(base, baseCents) || bad(start, startCents) || bad(raise, raise.trim() ? parseMoney(raise) : 1) || gradeProblem) return setError("Corrija os campos marcados.");
    onSave(result);
  }
  const photos = [["frontUrl", "Frente", false], ["backUrl", "Verso (opcional)", false], ["mediaUrl", "Mídia extra (opcional)", true]] as const;
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>{card.name ? "Editar carta" : "Adicionar carta"}</DialogTitle><DialogDescription>A carta pode ser salva incompleta no rascunho; para programar o leilão ela precisa estar completa.</DialogDescription></DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome" htmlFor="card-name" className="sm:col-span-2"><Input id="card-name" value={c.name} maxLength={150} onChange={e => set({ name: e.target.value })} placeholder="Charizard ex" autoComplete="off"/></Field>
        <Field label="Numeração" htmlFor="card-number"><Input id="card-number" value={c.number ?? ""} maxLength={40} onChange={e => set({ number: e.target.value })} placeholder="223/197" autoComplete="off"/></Field>
        <Field label="Coleção" htmlFor="card-collection"><Input id="card-collection" value={c.collection ?? ""} maxLength={120} onChange={e => set({ collection: e.target.value })} placeholder="Obsidiana em Chamas" autoComplete="off"/></Field>
        <Field label="Idioma" htmlFor="card-language"><Pick id="card-language" value={c.language} onChange={language => set({ language })} options={CARD_LANGUAGES.map(([code, label]) => [code, `${code} · ${label}`] as const)}/></Field>
        <Field label="Tipo de carta">
          <div className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1" role="radiogroup" aria-label="Tipo de carta">
            {CARD_KINDS.map(([kind, label]) => <button key={kind} type="button" role="radio" aria-checked={c.kind === kind} onClick={() => set({ kind })}
              className={cn("rounded px-3 py-1.5 text-sm font-semibold", c.kind === kind ? "bg-white shadow-sm" : "text-muted-foreground hover:text-foreground")}>{label}</button>)}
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
        <Field label="Valor base (Liga)" htmlFor="card-base" error={bad(base, baseCents)}><Input id="card-base" value={base} onChange={e => setBase(e.target.value)} inputMode="decimal" placeholder="120" autoComplete="off"/></Field>
        <Field label="Valor inicial" htmlFor="card-start" error={bad(start, startCents)}><Input id="card-start" value={start} onChange={e => setStart(e.target.value)} inputMode="decimal" placeholder="50" autoComplete="off"/></Field>
        <Field label="Incremento por lance" htmlFor="card-raise" className="sm:col-span-2" error={bad(raise, raise.trim() ? parseMoney(raise) : 1)}
          hint={raise.trim() ? "Valor definido por você." : suggested ? `Automático: ${formatMoney(suggested)}. Digite para mudar.` : "Deixe em branco para o valor automático."}>
          <Input id="card-raise" value={raise} onChange={e => setRaise(e.target.value)} inputMode="decimal" placeholder={suggested ? formatMoney(suggested).slice(3) : "automático"} autoComplete="off"/>
        </Field>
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
        <div className="rounded-lg bg-muted p-3 sm:col-span-2" aria-live="polite">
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

const blankCard = (): Card => ({ id: crypto.randomUUID(), name: "", number: "", collection: "", language: "PT", kind: "raw", condition: "NM", grader: null, grade: null, baseCents: null, startCents: null, incrementCents: null, frontUrl: null, backUrl: null, mediaUrl: null });

function EditorForm({ id, initial, groups, storage }: { id?: string; initial: Form; groups: Group[]; storage: boolean }) {
  const router = useRouter();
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
    if (added.length) set({ cards: [...form.cards, ...added.map(c => ({ ...blankCard(), ...c }))] });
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

  return <main className="staff-shell grid gap-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Button asChild variant="ghost"><Link href="/equipe/leiloes"><ArrowLeft/> Voltar aos leilões</Link></Button>
      <span className="text-sm text-muted-foreground">{dirty ? "Há alterações não salvas" : id ? "Rascunho salvo" : "Novo rascunho"}</span>
    </div>
    <h1>{id ? "Editar leilão" : "Novo leilão"}</h1>

    <section className="grid gap-4 rounded-xl border bg-card p-5" aria-labelledby="general-title">
      <h2 id="general-title" className="text-lg font-semibold">Informações gerais</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Nome do leilão" htmlFor="auction-name" className="sm:col-span-2"><Input id="auction-name" value={form.name} maxLength={120} onChange={e => set({ name: e.target.value })} placeholder="Leilão de quinta" autoComplete="off" className="bg-white"/></Field>
        <Field label="Grupo do WhatsApp" htmlFor="auction-group" className="sm:col-span-2" error={groups.length ? null : "O robô ainda não está em nenhum grupo. Adicione o número dele ao grupo do leilão."}>
          <Pick id="auction-group" value={form.groupJid} onChange={groupJid => set({ groupJid })} options={groupOptions(groups)} placeholder="Escolha o grupo"/>
        </Field>
        <Field label="Data" htmlFor="auction-date"><DatePicker id="auction-date" value={form.date} min={today} onChange={date => set({ date })}/></Field>
        <Field label="Horário da publicação" htmlFor="auction-time"><Input id="auction-time" type="time" value={form.time} onChange={e => set({ time: e.target.value })} className="bg-white"/></Field>
        <Field label="Encerramento dos lances" htmlFor="auction-end" className="sm:col-span-2" hint="No mesmo dia da publicação, horário de Brasília. Votos depois desse horário não contam.">
          <Input id="auction-end" type="time" value={form.endTime} onChange={e => set({ endTime: e.target.value || DEFAULT_END_TIME })} className="bg-white"/>
        </Field>
      </div>
      <div className="grid gap-2">
        <span className="text-sm font-semibold">Imagens de spoiler ({form.spoilers.length} de {MAX_SPOILERS})</span>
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
    </section>

    <section className="grid gap-3 rounded-xl border bg-card p-5" aria-labelledby="notices-title">
      <div><h2 id="notices-title" className="text-lg font-semibold">Avisos automáticos no grupo</h2><p className="text-xs text-muted-foreground">Mensagens que o robô envia sozinho durante o leilão.</p></div>
      {NOTICES.map(([key, label, hint]) => <label key={key} className="flex items-start gap-2.5 text-sm">
        <Checkbox className="mt-0.5" checked={form[key]} onCheckedChange={checked => set({ [key]: checked === true })}/>
        <span><span className="font-medium">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
      </label>)}
    </section>

    <section className="grid gap-4 rounded-xl border bg-card p-5" aria-labelledby="cards-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 id="cards-title" className="text-lg font-semibold">Cartas ({form.cards.length})</h2><p className="text-xs text-muted-foreground">A numeração é a ordem de publicação no WhatsApp. Arraste os cards ou use as setas para reordenar.</p></div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={downloadTemplate}><FileDown/> Modelo de planilha</Button>
          <Button variant="outline" asChild><label className="cursor-pointer"><FileUp/> Importar planilha<input type="file" accept=".csv,text/csv" className="sr-only" onChange={e => { void importFile(e.target.files?.[0]); e.target.value = ""; }}/></label></Button>
          <Button onClick={() => setEditing(blankCard())}><Plus/> Adicionar carta</Button>
        </div>
      </div>
      {form.cards.length === 0 ? <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhuma carta cadastrada. Use <b>Adicionar carta</b> para começar.</p> : <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {form.cards.map((card, i) => {
          const problem = cardProblem(card), label = card.name || "carta";
          return <li key={card.id} {...sortable("cards", i)} className={cn("flex cursor-grab flex-col overflow-hidden rounded-2xl border bg-white shadow-xs", drag?.list === "cards" && drag.index === i && "opacity-40")}>
            <div className="relative aspect-[4/3] bg-[#101a33]">
              {card.frontUrl
                /* eslint-disable-next-line @next/next/no-img-element -- stored card photo */
                ? <img src={card.frontUrl} alt={`Frente de ${label}`} draggable={false} className="size-full object-contain p-2"/>
                : <span className="flex size-full items-center justify-center text-xs font-medium text-white/45">Sem foto</span>}
              <span className="absolute top-3 left-3 flex h-7 items-center gap-0.5 rounded-full bg-white/90 pr-2.5 pl-1 text-xs font-bold tabular-nums shadow-sm"><GripVertical className="size-3.5 text-muted-foreground" aria-hidden="true"/>{i + 1}</span>
              {problem && <span className="absolute top-3 right-3 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900 shadow-sm">Incompleta</span>}
            </div>
            <div className="flex flex-1 flex-col gap-1.5 p-3.5">
              <p className="leading-snug font-semibold">{cardLabel(card) || "Carta sem nome"}</p>
              <p className="text-xs text-muted-foreground">{[card.collection, card.language, cardState(card)].filter(Boolean).join(" · ")}</p>
              <p className="text-sm tabular-nums">{card.startCents ? <>Inicial <b>{formatMoney(card.startCents)}</b>{card.incrementCents ? ` · +${formatMoney(card.incrementCents)}` : ""}</> : <span className="text-muted-foreground">Sem valor inicial</span>}</p>
              {problem && <p className="text-xs font-medium text-amber-800">Falta: {problem}.</p>}
              <div className="mt-auto flex items-center justify-between border-t pt-2">
                <span className="flex">
                  <Button variant="ghost" size="icon-sm" disabled={i === 0} onClick={() => set({ cards: move(form.cards, i, i - 1) })} aria-label={`Mover ${label} para antes`} title="Mover para antes"><ArrowUp className="-rotate-90"/></Button>
                  <Button variant="ghost" size="icon-sm" disabled={i === form.cards.length - 1} onClick={() => set({ cards: move(form.cards, i, i + 1) })} aria-label={`Mover ${label} para depois`} title="Mover para depois"><ArrowDown className="-rotate-90"/></Button>
                </span>
                <span className="flex">
                  <Button variant="ghost" size="icon-sm" onClick={() => setEditing(card)} aria-label={`Editar ${label}`} title="Editar"><Pencil/></Button>
                  <Button variant="ghost" size="icon-sm" onClick={() => set({ cards: [...form.cards.slice(0, i + 1), { ...card, id: crypto.randomUUID() }, ...form.cards.slice(i + 1)] })} aria-label={`Duplicar ${label}`} title="Duplicar"><Copy/></Button>
                  <Button variant="ghost" size="icon-sm" onClick={() => setRemoving(card)} aria-label={`Remover ${label}`} title="Remover"><Trash2/></Button>
                </span>
              </div>
            </div>
          </li>;
        })}
      </ol>}
    </section>

    <ErrorBox>{error}</ErrorBox>
    <div className="flex flex-wrap items-center justify-end gap-2">
      {incomplete > 0 && <span className="mr-auto text-sm text-amber-800">{incomplete === 1 ? "1 carta incompleta" : `${incomplete} cartas incompletas`}: complete antes de programar.</span>}
      <Button variant="outline" disabled={Boolean(busy) || !form.name.trim()} onClick={saveDraft}><Save/> {busy === "draft" ? "Salvando…" : "Salvar rascunho"}</Button>
      <Button disabled={Boolean(busy) || !form.name.trim()} onClick={() => setConfirmSchedule(true)}><CalendarClock/> {busy === "schedule" ? "Programando…" : "Programar publicação"}</Button>
    </div>

    {editing && <CardDialog key={editing.id} card={editing} storage={storage} onClose={() => setEditing(null)}
      onSave={card => { set({ cards: form.cards.some(c => c.id === card.id) ? form.cards.map(c => c.id === card.id ? card : c) : [...form.cards, card] }); setEditing(null); }}/>}
    <Confirm open={Boolean(removing)} onOpenChange={open => { if (!open) setRemoving(null); }} destructive title="Remover esta carta?" action="Remover carta"
      description={<>A carta <b>{removing ? cardLabel(removing) || "sem nome" : ""}</b> sai do leilão. A alteração vale quando o rascunho for salvo.</>}
      onConfirm={() => { if (removing) set({ cards: form.cards.filter(c => c.id !== removing.id) }); setRemoving(null); }}/>
    <Confirm open={confirmSchedule} onOpenChange={setConfirmSchedule} title="Programar a publicação?" action="Programar" onConfirm={schedule}
      description={<>O robô publicará {form.spoilers.length ? `${form.spoilers.length} spoiler(s) e ` : ""}<b>{form.cards.length} carta(s)</b> em <b>{groupName ?? "grupo não escolhido"}</b> no dia {form.date ? dayText(form.date) : "(sem data)"} às {form.time || "(sem horário)"}, e encerrará os lances às {form.endTime}. Até a publicação começar, dá para voltar ao rascunho.</>}/>
  </main>;
}

/** Create (no id) or edit a draft auction. Auctions that left the draft status are only shown, not edited. */
export default function AuctionEditor({ id }: { id?: string }) {
  const { data, error } = useLoad<Loaded>(id ? `/api/staff/auctions/${id}` : "/api/staff/auctions");
  if (!data) return <main className="staff-shell"><h1>{id ? "Editar leilão" : "Novo leilão"}</h1>{error ? <ErrorBox>{error}</ErrorBox> : <Loading/>}</main>;
  const auction = id ? data.auction : undefined;
  if (auction && auction.status !== "draft") return <main className="staff-shell grid gap-4">
    <h1>{auction.name}</h1>
    <p className="text-sm text-muted-foreground">Este leilão já saiu do rascunho e não pode mais ser editado aqui.</p>
    <Button asChild className="justify-self-start"><Link href={`/equipe/leiloes/${auction.id}`}>Abrir o leilão</Link></Button>
  </main>;
  const start = auction?.starts_at ? spParts(auction.starts_at) : { date: auction?.ends_at ? spParts(auction.ends_at).date : "", time: "" };
  const initial: Form = {
    name: auction?.name ?? "", groupJid: auction?.chat_jid ?? (data.groups.length === 1 ? data.groups[0].jid : ""),
    date: start.date, time: start.time, endTime: auction?.ends_at ? spParts(auction.ends_at).time : DEFAULT_END_TIME, spoilers: auction?.spoilers ?? [],
    notifyReminder: auction ? auction.notify_reminder === 1 : true, notifyBuyout: auction ? auction.notify_buyout === 1 : true, notifyResults: auction ? auction.notify_results === 1 : true,
    cards: (id ? data.cards ?? [] : []).map(c => ({
      id: c.id, name: c.name, number: c.number ?? "", collection: c.collection ?? "", language: c.language, kind: c.kind, condition: c.condition, grader: c.grader, grade: c.grade,
      baseCents: c.base_cents, startCents: c.start_cents, incrementCents: c.increment_cents, frontUrl: c.front_url, backUrl: c.back_url, mediaUrl: c.media_url,
    })),
  };
  return <EditorForm key={id ?? "new"} id={id} initial={initial} groups={data.groups} storage={data.storage}/>;
}
