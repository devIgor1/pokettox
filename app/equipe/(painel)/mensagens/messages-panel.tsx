"use client";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowDown, ArrowLeft, ArrowUp, AtSign, Bold, CalendarClock, Code, Image as ImageIcon, Italic, List, ListOrdered, MessageSquarePlus, Pencil, Plus, Quote, RefreshCw,
  BookmarkPlus, Save, Send, Smile, Sparkles, Strikethrough, Trash2, Users, Vote, X,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime, spParts } from "@/lib/time";
import { DatePicker, dayText } from "../date-picker";
import { EmptyState, Page, PageHeader, PillTabs, Surface } from "../panel-kit";
import { Confirm, ErrorBox, Field, Loading, Pick, StatusBadge, Thumb, UploadButton, api, errorText, groupOptions, useLoad, type Group } from "../panel-ui";
import { WhatsAppText } from "./whatsapp-text";

type Poll = { name: string; options: string[]; multiple: boolean };
type Message = {
  id: string; chat_jid: string | null; subject: string | null; body: string; mention_all: number; images: string[]; poll: Poll | null;
  status: string; send_at: number | null; sent_at: number | null; error: string | null; updated_at: number;
};
type SpoilerAuction = { id: string; name: string; status: string; chat_jid: string | null; starts_at: number | null; ends_at: number | null; spoilers: string[] };
type Data = { messages: Message[]; groups: Group[]; storage: boolean; auctions: SpoilerAuction[] };
type Draft = { id?: string; groupJid: string; body: string; mentionAll: boolean; images: string[]; poll: Poll | null; date: string; time: string };
type View = "drafts" | "scheduled" | "history" | "templates";

const BODY_MAX = 4000, MAX_IMAGES = 10, MAX_OPTIONS = 12;
/** Formatting buttons: label, icon and either the WhatsApp marker that wraps the selection or a line prefix. */
const TOOLS: [string, typeof Bold, string][] = [
  ["Negrito", Bold, "*"], ["Itálico", Italic, "_"], ["Tachado", Strikethrough, "~"], ["Monoespaçado", Code, "```"],
  ["Lista com marcadores", List, "bullets"], ["Lista numerada", ListOrdered, "numbers"], ["Citação", Quote, "quote"],
];
const EMOJIS = ["🔥", "⚡", "✨", "🎉", "🏆", "💰", "💎", "🃏", "📦", "🚚", "⏰", "📅", "📣", "📌", "✅", "❌", "⚠️", "👀", "👉", "👇", "🙏", "👏", "💪", "🤝", "❤️", "😀", "😍", "🤩", "😎", "🤔"];

/** Writes a message. With `template`, it edits a saved template instead: there is nothing to send, only to save. */
function Editor({ initial, template, groups, storage, onClose }: { initial: Draft; template?: boolean; groups: Group[]; storage: boolean; onClose: (changed: boolean) => void }) {
  const [draft, setDraft] = useState(initial), [busy, setBusy] = useState(""), [error, setError] = useState(""), [confirmSend, setConfirmSend] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null), [today] = useState(() => spParts(Date.now()).date);
  const set = (patch: Partial<Draft>) => setDraft(d => ({ ...d, ...patch }));
  const groupName = groups.find(g => g.jid === draft.groupJid)?.subject;

  /** Replaces the selected text (or inserts at the cursor) and keeps the focus in the field. */
  function edit(change: (selected: string) => { text: string; select?: [number, number] }) {
    const el = area.current;
    if (!el) return;
    const { selectionStart: from, selectionEnd: to } = el, result = change(draft.body.slice(from, to));
    set({ body: (draft.body.slice(0, from) + result.text + draft.body.slice(to)).slice(0, BODY_MAX) });
    const [a, b] = result.select ?? [result.text.length, result.text.length];
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(from + a, from + b); });
  }
  const wrap = (mark: string) => edit(selected => ({ text: `${mark}${selected || "texto"}${mark}`, select: [mark.length, mark.length + (selected || "texto").length] }));
  const lines = (prefix: (index: number) => string) => edit(selected => ({ text: (selected || "item").split("\n").map((line, i) => prefix(i) + line).join("\n") }));
  const format = (code: string) => code === "bullets" ? lines(() => "- ") : code === "numbers" ? lines(i => `${i + 1}. `) : code === "quote" ? lines(() => "> ") : wrap(code);
  const setPoll = (patch: Partial<Poll>) => set({ poll: { ...draft.poll!, ...patch } });
  const moveOption = (index: number, by: number) => {
    const options = [...draft.poll!.options];
    [options[index], options[index + by]] = [options[index + by], options[index]];
    setPoll({ options });
  };

  async function save(intent: "draft" | "send" | "schedule" | "template") {
    if (busy) return;
    setBusy(intent); setError("");
    try {
      // "Save as template" from an ordinary message keeps a copy and leaves the message open.
      const copy = intent === "template" && !template;
      await api("/api/staff/messages", "POST", { ...draft, id: copy ? undefined : draft.id, groupJid: draft.groupJid || null, intent });
      if (intent === "template") { toast.success(copy ? "Modelo salvo. Ele fica na aba Modelos." : "Modelo atualizado."); if (copy) return; return onClose(true); }
      toast.success(intent === "draft" ? "Rascunho salvo." : intent === "send" ? "Mensagem na fila. O robô envia em alguns segundos." : `Envio programado para ${dayText(draft.date)} às ${draft.time}.`);
      onClose(true);
    } catch (e) { setError(errorText(e)); } finally { setBusy(""); }
  }

  return <>
    <div className="grid gap-4">
      <button type="button" onClick={() => onClose(false)} className="group inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4 transition-transform group-hover:-translate-x-0.5"/> Voltar às mensagens
      </button>
      <PageHeader title={template ? "Editar modelo" : initial.id ? "Editar mensagem" : "Nova mensagem"}/>
    </div>
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Surface bodyClassName="grid gap-5">
        <Field label="Grupo de destino" htmlFor="message-group" error={groups.length ? null : "O robô ainda não está em nenhum grupo. Adicione o número dele a um grupo."}>
          <Pick id="message-group" value={draft.groupJid} onChange={groupJid => set({ groupJid })} options={groupOptions(groups)} placeholder="Escolha o grupo"/>
        </Field>
        <Field label="Mensagem" htmlFor="message-body" hint={`${draft.body.length} de ${BODY_MAX} caracteres. Links são reconhecidos automaticamente.`}>
          <div className="flex flex-wrap gap-0.5 rounded-t-[.625rem] border border-b-0 border-input bg-muted/50 p-1" role="toolbar" aria-label="Formatação">
            {TOOLS.map(([label, Icon, code]) => <Button key={label} type="button" variant="ghost" size="icon-sm" onClick={() => format(code)} aria-label={label} title={label}><Icon/></Button>)}
            <Popover>
              <PopoverTrigger asChild><Button type="button" variant="ghost" size="icon-sm" aria-label="Emojis" title="Emojis"><Smile/></Button></PopoverTrigger>
              <PopoverContent className="grid w-64 grid-cols-6 gap-1 rounded-xl p-2">
                {EMOJIS.map(emoji => <button key={emoji} type="button" className="rounded-md p-1 text-xl transition-colors hover:bg-accent" onClick={() => edit(() => ({ text: emoji }))}>{emoji}</button>)}
              </PopoverContent>
            </Popover>
          </div>
          <Textarea ref={area} id="message-body" value={draft.body} onChange={e => set({ body: e.target.value })} maxLength={BODY_MAX} rows={8} className="rounded-t-none!" placeholder="Escreva a mensagem…"/>
        </Field>
        <label className="flex w-fit items-center gap-2.5 text-sm font-medium">
          <Checkbox checked={draft.mentionAll} onCheckedChange={checked => set({ mentionAll: checked === true })}/>
          <AtSign className="size-4 text-muted-foreground"/> Marcar todos os participantes do grupo
        </label>

        <div className="grid gap-2.5">
          <span className="flex items-center gap-2 text-[0.8125rem] font-semibold"><ImageIcon className="size-4 text-muted-foreground"/> Imagens ({draft.images.length} de {MAX_IMAGES})</span>
          {!storage && <p className="text-xs text-muted-foreground">Para anexar imagens, falta configurar o armazenamento de arquivos (Vercel Blob). Veja OPERACAO.md.</p>}
          <div className="flex flex-wrap gap-3">
            {draft.images.map((url, i) => <Thumb key={url} url={url} alt={`Imagem ${i + 1}`} onRemove={() => set({ images: draft.images.filter(u => u !== url) })}/>)}
            {draft.images.length < MAX_IMAGES && <UploadButton folder="mensagens" label="Anexar" multiple disabled={!storage} className="size-24 min-h-0"
              onStored={url => setDraft(d => d.images.length < MAX_IMAGES ? { ...d, images: [...d.images, url] } : d)} onError={setError}/>}
          </div>
        </div>

        <div className="grid gap-3 rounded-xl border bg-muted/40 p-4">
          <label className="flex items-center justify-between gap-3 text-sm font-semibold">
            <span className="flex items-center gap-2"><Vote className="size-4 text-muted-foreground"/> Enquete</span>
            <Switch checked={Boolean(draft.poll)} onCheckedChange={on => set({ poll: on ? { name: "", options: ["", ""], multiple: false } : null })} aria-label="Adicionar enquete"/>
          </label>
          {draft.poll && <>
            <Field label="Pergunta" htmlFor="poll-name"><Input id="poll-name" value={draft.poll.name} maxLength={255} onChange={e => setPoll({ name: e.target.value })}/></Field>
            <div className="grid gap-2">
              <span className="text-[0.8125rem] font-semibold">Opções de resposta</span>
              {draft.poll.options.map((option, i) => <div key={i} className="flex items-center gap-1.5">
                <Input value={option} maxLength={100} aria-label={`Opção ${i + 1}`} placeholder={`Opção ${i + 1}`} onChange={e => setPoll({ options: draft.poll!.options.map((o, n) => n === i ? e.target.value : o) })}/>
                <Button type="button" variant="ghost" size="icon-sm" disabled={i === 0} onClick={() => moveOption(i, -1)} aria-label={`Subir a opção ${i + 1}`}><ArrowUp/></Button>
                <Button type="button" variant="ghost" size="icon-sm" disabled={i === draft.poll!.options.length - 1} onClick={() => moveOption(i, 1)} aria-label={`Descer a opção ${i + 1}`}><ArrowDown/></Button>
                <Button type="button" variant="ghost" size="icon-sm" disabled={draft.poll!.options.length <= 2} onClick={() => setPoll({ options: draft.poll!.options.filter((_, n) => n !== i) })} aria-label={`Remover a opção ${i + 1}`}><X/></Button>
              </div>)}
              {draft.poll.options.length < MAX_OPTIONS && <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setPoll({ options: [...draft.poll!.options, ""] })}><Plus/> Adicionar opção</Button>}
            </div>
            <label className="flex items-center gap-2.5 text-sm font-medium"><Checkbox checked={draft.poll.multiple} onCheckedChange={checked => setPoll({ multiple: checked === true })}/> Permitir mais de uma resposta</label>
          </>}
        </div>

        {!template && <div className="grid gap-3 rounded-xl border bg-muted/40 p-4">
          <span className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="size-4 text-muted-foreground"/> Programar envio (horário de Brasília)</span>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Data" htmlFor="message-date"><DatePicker id="message-date" value={draft.date} min={today} onChange={date => set({ date })}/></Field>
            <Field label="Horário" htmlFor="message-time"><Input id="message-time" type="time" value={draft.time} onChange={e => set({ time: e.target.value })}/></Field>
          </div>
        </div>}

        <ErrorBox>{error}</ErrorBox>
        {template ? <div className="flex justify-end border-t pt-5"><Button disabled={Boolean(busy)} onClick={() => save("template")}><Save/> {busy ? "Salvando…" : "Salvar modelo"}</Button></div> : <div className="flex flex-wrap justify-end gap-2 border-t pt-5">
          <Button variant="ghost" className="mr-auto" disabled={Boolean(busy)} onClick={() => save("template")}><BookmarkPlus/> {busy === "template" ? "Salvando…" : "Salvar como modelo"}</Button>
          <Button variant="outline" disabled={Boolean(busy)} onClick={() => save("draft")}><Save/> {busy === "draft" ? "Salvando…" : "Salvar rascunho"}</Button>
          <Button variant="secondary" disabled={Boolean(busy) || !draft.date || !draft.time} onClick={() => save("schedule")}><CalendarClock/> {busy === "schedule" ? "Programando…" : "Programar envio"}</Button>
          <Button disabled={Boolean(busy)} onClick={() => setConfirmSend(true)}><Send/> {busy === "send" ? "Enviando…" : "Enviar agora"}</Button>
        </div>}
      </Surface>

      {/* Sticky below the panel's top bar. The preview imitates WhatsApp, so it keeps its light colors in the dark theme too. */}
      <aside className="grid gap-2 lg:sticky lg:top-20" aria-label="Pré-visualização">
        <span className="text-[0.8125rem] font-semibold">Pré-visualização</span>
        <div className="overflow-hidden rounded-2xl border text-neutral-900 shadow-(--elevate)">
        <div className="flex items-center gap-2.5 border-b border-black/10 bg-[#f0f2f5] px-3.5 py-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#c5ccd0] text-white" aria-hidden="true"><Users className="size-4"/></span>
          <span className={groupName ? "truncate text-sm font-semibold" : "truncate text-sm font-semibold text-black/50"}>{groupName ?? "Nenhum grupo escolhido"}</span>
        </div>
        <div className="grid min-h-44 content-start justify-items-start gap-2 bg-[#e9e2d8] p-4">
          {!draft.body.trim() && !draft.images.length && !draft.poll && <p className="text-sm text-black/50">A mensagem aparece aqui enquanto você escreve.</p>}
          {draft.body.trim() && draft.images.length === 0 && <div className="max-w-full rounded-lg bg-white p-2.5 shadow-sm"><WhatsAppText text={draft.body}/>{draft.mentionAll && <p className="mt-1 text-xs text-sky-700">@todos</p>}</div>}
          {draft.images.map((url, i) => <div key={url} className="max-w-full rounded-lg bg-white p-1.5 shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element -- preview of the stored image */}
            <img src={url} alt={`Imagem ${i + 1}`} className="max-h-56 rounded-md"/>
            {i === 0 && draft.body.trim() && <div className="p-1 pt-2"><WhatsAppText text={draft.body}/>{draft.mentionAll && <p className="mt-1 text-xs text-sky-700">@todos</p>}</div>}
          </div>)}
          {draft.poll && <div className="w-full rounded-lg bg-white p-3 shadow-sm">
            <p className="text-sm font-semibold">{draft.poll.name || "Pergunta da enquete"}</p>
            <p className="mb-2 text-xs text-black/50">{draft.poll.multiple ? "Selecione uma ou mais opções" : "Selecione uma opção"}</p>
            <ul className="grid gap-2">{draft.poll.options.filter(o => o.trim()).map((o, i) => <li key={i} className="flex items-center gap-2 text-sm"><span className={`size-4 shrink-0 border-2 border-black/30 ${draft.poll!.multiple ? "rounded" : "rounded-full"}`}/>{o}</li>)}</ul>
          </div>}
        </div>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">Ordem no grupo: texto, imagens e, por último, a enquete. Textos com mais de 1.000 caracteres vão em uma mensagem separada, antes das imagens.</p>
      </aside>
    </div>
    <Confirm open={confirmSend} onOpenChange={setConfirmSend} title="Enviar agora?" action="Enviar agora" onConfirm={() => save("send")}
      description={<>A mensagem será publicada em <b>{groupName ?? "nenhum grupo escolhido"}</b>{draft.mentionAll ? ", marcando todos os participantes" : ""}. Depois de enviada, não dá para editar nem apagar pelo painel.</>}/>
  </>;
}

const preview = (m: Message) => m.body.trim().replace(/\s+/g, " ").slice(0, 90) || (m.poll ? `Enquete: ${m.poll.name}` : m.images.length ? "Só imagens" : "(vazia)");
const toDraft = (m: Message): Draft => {
  const at = m.send_at && m.status === "scheduled" ? spParts(m.send_at) : { date: "", time: "" };
  return { id: m.id, groupJid: m.chat_jid ?? "", body: m.body, mentionAll: m.mention_all === 1, images: m.images, poll: m.poll, ...at };
};

/** A new message announcing an auction: its spoiler images, group and dates, ready to be edited and sent or scheduled. */
function spoilerDraft(a: SpoilerAuction): Draft {
  const start = a.starts_at ? spParts(a.starts_at) : null, end = a.ends_at ? spParts(a.ends_at) : null;
  const lines = [`*${a.name}*`, start ? `📅 ${dayText(start.date)} às ${start.time}` : "", end ? `⏰ Lances até ${end.time}` : ""];
  return { groupJid: a.chat_jid ?? "", body: lines.filter(Boolean).join("\n"), mentionAll: false, images: a.spoilers.slice(0, MAX_IMAGES), poll: null, date: "", time: "" };
}

export default function MessagesPanel() {
  const { data, error, reload } = useLoad<Data>("/api/staff/messages", 8000);
  const [view, setView] = useState<View>("drafts"), [editing, setEditing] = useState<Draft | null>(null), [editingTemplate, setEditingTemplate] = useState(false);
  const [ask, setAsk] = useState<{ message: Message; action: "delete" | "cancel" } | null>(null), [busy, setBusy] = useState(""), [picking, setPicking] = useState(false);
  if (!data) return <Page><PageHeader title="Mensagens"/>{error ? <ErrorBox>{error}</ErrorBox> : <Loading/>}</Page>;
  if (editing) return <Page><Editor initial={editing} template={editingTemplate} groups={data.groups} storage={data.storage} onClose={() => { setEditing(null); setEditingTemplate(false); void reload(); }}/></Page>;

  const lists: Record<View, Message[]> = {
    drafts: data.messages.filter(m => m.status === "draft"), scheduled: data.messages.filter(m => m.status === "scheduled"),
    history: data.messages.filter(m => !["draft", "scheduled", "template"].includes(m.status)), templates: data.messages.filter(m => m.status === "template"),
  };
  /** Empty list of each tab: icon, title and (for templates) how to create the first one. */
  const empty: Record<View, [typeof Pencil, string, string?]> = {
    drafts: [Pencil, "Nenhum rascunho salvo."], scheduled: [CalendarClock, "Nenhum envio programado."], history: [Send, "Nenhuma mensagem enviada ainda."],
    templates: [BookmarkPlus, "Nenhum modelo salvo.", "Ao escrever uma mensagem, use “Salvar como modelo” para reaproveitar o texto depois."],
  };
  async function run(message: Message, action: "delete" | "cancel" | "retry") {
    setBusy(message.id);
    try {
      await api(`/api/staff/messages/${message.id}/${action}`, "POST");
      toast.success({ delete: message.status === "template" ? "Modelo excluído." : "Rascunho excluído.", cancel: "Envio cancelado.", retry: "Nova tentativa na fila." }[action]);
    } catch (e) { toast.error(errorText(e)); } finally { setBusy(""); void reload(); }
  }
  const when = (m: Message) => m.status === "sent" && m.sent_at ? formatDateTime(m.sent_at) : m.send_at ? formatDateTime(m.send_at) : formatDateTime(m.updated_at);
  const rows = lists[view], [EmptyIcon, emptyTitle, emptyHint] = empty[view];

  return <Page>
    <PageHeader title="Mensagens" description="Escreva, programe e acompanhe as mensagens que o robô envia nos grupos.">
        <Button variant="outline" onClick={() => setPicking(true)}><Sparkles/> Spoiler de leilão</Button>
        <Button onClick={() => setEditing({ groupJid: data.groups.length === 1 ? data.groups[0].jid : "", body: "", mentionAll: false, images: [], poll: null, date: "", time: "" })}><MessageSquarePlus/> Nova mensagem</Button>
    </PageHeader>
    <ErrorBox>{error}</ErrorBox>
    <PillTabs<View> value={view} onChange={setView} label="Listas de mensagens" className="justify-self-start" items={[
      { value: "drafts", label: "Rascunhos", count: lists.drafts.length }, { value: "scheduled", label: "Programadas", count: lists.scheduled.length },
      { value: "history", label: "Histórico de envios" }, { value: "templates", label: "Modelos", count: lists.templates.length },
    ]}/>
    {rows.length === 0 ? <EmptyState icon={EmptyIcon} title={emptyTitle} description={emptyHint}/> : <Surface flush>
      <Table>
        <TableHeader><TableRow>
          <TableHead>Mensagem</TableHead><TableHead>Grupo</TableHead><TableHead>{view === "drafts" || view === "templates" ? "Salva em" : view === "scheduled" ? "Envio em" : "Data"}</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Ações</TableHead>
        </TableRow></TableHeader>
        <TableBody>{rows.map(m => <TableRow key={m.id}>
          <TableCell className="max-w-80 whitespace-normal">
            <span className="line-clamp-2 text-sm">{preview(m)}</span>
            <span className="text-xs text-muted-foreground">{[m.images.length ? `${m.images.length} ${m.images.length === 1 ? "imagem" : "imagens"}` : "", m.poll ? "enquete" : "", m.mention_all ? "marca todos" : ""].filter(Boolean).join(" · ")}</span>
            {m.status === "failed" && <span className="mt-1 block text-xs text-red-800 dark:text-red-300">Motivo: {m.error || "não informado pelo WhatsApp"}</span>}
          </TableCell>
          <TableCell>{m.subject ?? (m.chat_jid ? "Grupo removido" : "—")}</TableCell>
          <TableCell className="whitespace-nowrap">{when(m)}</TableCell>
          <TableCell>{m.status === "template" ? <span className="text-xs font-semibold text-muted-foreground">Modelo</span> : <StatusBadge status={m.status} kind="message"/>}</TableCell>
          <TableCell><div className="flex justify-end gap-1.5">
            {(m.status === "draft" || m.status === "scheduled") && <Button variant="outline" size="sm" disabled={busy === m.id} onClick={() => setEditing(toDraft(m))}><Pencil/> Editar</Button>}
            {m.status === "template" && <>
              <Button size="sm" onClick={() => setEditing({ ...toDraft(m), id: undefined })}><MessageSquarePlus/> Usar</Button>
              <Button variant="outline" size="sm" onClick={() => { setEditingTemplate(true); setEditing(toDraft(m)); }}><Pencil/> Editar</Button>
            </>}
            {(m.status === "draft" || m.status === "template") && <Button variant="ghost" size="sm" disabled={busy === m.id} onClick={() => setAsk({ message: m, action: "delete" })}><Trash2/> Excluir</Button>}
            {m.status === "scheduled" && <Button variant="ghost" size="sm" disabled={busy === m.id} onClick={() => setAsk({ message: m, action: "cancel" })}><X/> Cancelar envio</Button>}
            {m.status === "failed" && <Button variant="outline" size="sm" disabled={busy === m.id} onClick={() => run(m, "retry")}><RefreshCw/> Tentar de novo</Button>}
          </div></TableCell>
        </TableRow>)}</TableBody>
      </Table>
    </Surface>}
    <Dialog open={picking} onOpenChange={setPicking}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>Spoiler de leilão</DialogTitle><DialogDescription>Escolha o leilão. A mensagem abre com as imagens de spoiler, o grupo e as datas dele, para você revisar e enviar ou programar.</DialogDescription></DialogHeader>
        {data.auctions.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum leilão em rascunho, programado ou em andamento tem imagens de spoiler. Adicione as imagens no cadastro do leilão.</p> : <ul className="grid gap-2">
          {data.auctions.map(a => <li key={a.id}><button type="button" onClick={() => { setPicking(false); setEditing(spoilerDraft(a)); }} className="flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-colors hover:bg-accent">
            <Thumb url={a.spoilers[0]} alt="" className="size-14"/>
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{a.name}</span><span className="block text-xs text-muted-foreground">{a.starts_at ? formatDateTime(a.starts_at) : "Sem data"} · {a.spoilers.length} {a.spoilers.length === 1 ? "imagem" : "imagens"}</span></span>
            <StatusBadge status={a.status}/>
          </button></li>)}
        </ul>}
      </DialogContent>
    </Dialog>
    <Confirm open={Boolean(ask)} onOpenChange={open => { if (!open) setAsk(null); }} destructive
      title={ask?.action === "delete" ? (ask.message.status === "template" ? "Excluir este modelo?" : "Excluir este rascunho?") : "Cancelar este envio?"} action={ask?.action === "delete" ? "Excluir" : "Cancelar envio"}
      description={ask?.action === "delete" ? "Ele será apagado e não poderá ser recuperado." : "A mensagem não será enviada. Ela continua no histórico como cancelada."}
      onConfirm={() => { if (ask) void run(ask.message, ask.action); setAsk(null); }}/>
  </Page>;
}
