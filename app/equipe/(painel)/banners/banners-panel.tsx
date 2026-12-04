"use client";
// Slides of the carousel at the top of the home page: banners sent by staff plus the built-in opening block.
import { useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ExternalLink, Images, LayoutTemplate, LoaderCircle, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { Banner } from "@/app/api/staff/banners/route";
import { cn } from "@/lib/utils";
import { EmptyState, Notice, Page, PageHeader, Reveal, Surface } from "../panel-kit";
import { Badge, Confirm, ErrorBox, Field, Loading, Thumb, UploadButton, api, errorText, useLoad } from "../panel-ui";

type Loaded = { banners: Banner[]; storage: boolean };
type Draft = { id?: string; title: string; imageUrl: string | null; mobileImageUrl: string | null; linkUrl: string };
const TITLE = "Banners do site", ABOUT = "Imagens que passam no topo da página inicial, na ordem abaixo. O bloco de apresentação da loja é um dos slides: dá para mudar a posição dele ou ocultá-lo.";
const move = <T,>(list: T[], from: number, to: number) => { const next = [...list]; next.splice(to, 0, ...next.splice(from, 1)); return next; };

/** Add or edit one banner: the picture (and an optional one for phones), what it says and where it leads. */
function BannerDialog({ banner, storage, onSave, onClose }: { banner: Draft; storage: boolean; onSave: (banner: Draft) => Promise<void>; onClose: () => void }) {
  const [b, setB] = useState(banner), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const set = (patch: Partial<Draft>) => setB(current => ({ ...current, ...patch }));
  async function submit() {
    if (busy) return;
    if (!b.imageUrl) return setError("Envie a imagem do banner.");
    if (b.title.trim().length < 3) return setError("Descreva a imagem em poucas palavras.");
    setBusy(true); setError("");
    try { await onSave(b); } catch (e) { setError(errorText(e)); setBusy(false); }
  }
  const pictures = [["imageUrl", "Imagem para computador", "2320 × 1040 px (proporção 20:9)"], ["mobileImageUrl", "Imagem para celular (opcional)", "1080 × 1350 px (proporção 4:5)"]] as const;
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>{banner.id ? "Editar banner" : "Adicionar banner"}</DialogTitle>
        <DialogDescription>A imagem preenche toda a área do carrossel e as bordas podem ser cortadas: deixe textos e logotipos longe das bordas.</DialogDescription></DialogHeader>
      <div className="grid gap-4">
        {!storage && <Notice tone="warn">Para enviar imagens, falta configurar o armazenamento de arquivos (Vercel Blob). Veja OPERACAO.md.</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          {pictures.map(([key, label, size]) => <div key={key} className="grid content-start gap-1.5">
            <span className="text-sm font-semibold">{label}</span>
            {b[key] ? <Thumb url={b[key]!} alt={label} onRemove={() => set({ [key]: null })} className={cn("h-auto w-full", key === "imageUrl" ? "aspect-[20/9]" : "aspect-[4/5] max-w-44")}/>
              : <UploadButton folder="banners" label="Enviar imagem" disabled={!storage} className="min-h-32" onStored={url => set({ [key]: url })} onError={setError}/>}
            <p className="text-xs text-muted-foreground">Tamanho indicado: {size}.{key === "mobileImageUrl" ? " Sem ela, o celular mostra o centro da imagem de computador." : ""}</p>
          </div>)}
        </div>
        <Field label="Descrição da imagem" htmlFor="banner-title" hint="O que o banner diz, em uma frase. É lida por leitores de tela e aparece se a imagem não carregar.">
          <Input id="banner-title" value={b.title} maxLength={160} onChange={e => set({ title: e.target.value })} placeholder="Leilão especial de fim de ano, dia 20 às 20h" autoComplete="off"/>
        </Field>
        <Field label="Link ao clicar (opcional)" htmlFor="banner-link" hint="Uma página do site, como /conta/cadastro ou /#calendario, ou um endereço completo começando com https://.">
          <Input id="banner-link" value={b.linkUrl} maxLength={500} onChange={e => set({ linkUrl: e.target.value })} placeholder="/#calendario" autoComplete="off" inputMode="url"/>
        </Field>
      </div>
      <ErrorBox>{error}</ErrorBox>
      <DialogFooter><Button variant="outline" onClick={onClose} disabled={busy}>Cancelar</Button><Button onClick={submit} disabled={busy}>{busy ? <LoaderCircle className="animate-spin"/> : <Save/>} Salvar banner</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

export default function BannersPanel() {
  const { data, error: loadError } = useLoad<Loaded>("/api/staff/banners");
  const [changed, setChanged] = useState<Banner[] | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [editing, setEditing] = useState<Draft | null>(null), [removing, setRemoving] = useState<Banner | null>(null);
  if (!data) return <Page><PageHeader title={TITLE} description={ABOUT}/>{loadError ? <ErrorBox>{loadError}</ErrorBox> : <Loading/>}</Page>;
  const banners = changed ?? data.banners, images = banners.filter(b => b.kind === "image"), visible = banners.filter(b => b.active === 1);
  /** Sends a change and shows the list the server answers with. `optimistic` is what the list looks like meanwhile. */
  async function send(body: Record<string, unknown>, done?: string, optimistic?: Banner[]) {
    if (optimistic) setChanged(optimistic);
    setBusy(true); setError("");
    try {
      const result = await api<{ banners: Banner[] }>("/api/staff/banners", "POST", body);
      setChanged(result.banners);
      if (done) toast.success(done);
    } catch (e) { setChanged(null); setError(errorText(e)); throw e; } finally { setBusy(false); }
  }
  const quiet = (promise: Promise<void>) => { promise.catch(() => {}); };
  const reorder = (from: number, to: number) => { const next = move(banners, from, to); quiet(send({ action: "order", ids: next.map(b => b.id) }, undefined, next)); };
  return <Page>
    <PageHeader title={TITLE} description={ABOUT}>
      <Button asChild variant="outline"><a href="/" target="_blank" rel="noopener noreferrer"><ExternalLink/> Ver a página inicial</a></Button>
      <Button onClick={() => setEditing({ title: "", imageUrl: null, mobileImageUrl: null, linkUrl: "" })}><Plus/> Adicionar banner</Button>
    </PageHeader>
    <ErrorBox>{error || loadError}</ErrorBox>
    {visible.length === 0 && <Notice tone="warn">Nenhum slide está visível. Enquanto for assim, a página inicial mostra o bloco de apresentação da loja.</Notice>}
    <Reveal delay={0.05}><Surface flush title={`Slides (${banners.length})`} note="A numeração é a ordem em que passam. Com um só slide visível, a página inicial não mostra as setas do carrossel." aria-label="Slides do carrossel">
      <ol>{banners.map((banner, i) => {
        const intro = banner.kind === "intro", name = intro ? "Apresentação da loja" : banner.title;
        return <li key={banner.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-5 py-4 last:border-0", banner.active !== 1 && "bg-muted/40")}>
          <span className="w-5 text-sm font-semibold text-muted-foreground tabular-nums">{i + 1}</span>
          {intro ? <span className="flex aspect-[20/9] w-36 shrink-0 items-center justify-center rounded-xl border bg-muted text-muted-foreground"><LayoutTemplate className="size-6" aria-hidden="true"/></span>
            : <Thumb url={banner.image_url ?? ""} alt={banner.title} className={cn("aspect-[20/9] h-auto w-36", banner.active !== 1 && "opacity-60")}/>}
          <div className="min-w-0 flex-1 basis-56">
            <p className="flex flex-wrap items-center gap-2 font-semibold">{name}{banner.active === 1 ? <Badge tone="good" pulse={false}>Visível</Badge> : <Badge pulse={false}>Oculto</Badge>}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{intro ? "Bloco original da página: título, botões de conta e do grupo, e a enquete de exemplo. Não tem imagem para trocar."
              : <>{banner.link_url ? <>Leva para <span className="font-medium text-foreground break-all">{banner.link_url}</span></> : "Sem link"} · {banner.mobile_image_url ? "com imagem própria para celular" : "mesma imagem no celular"}</>}</p>
          </div>
          <div className="flex items-center gap-1">
            <label className="mr-2 flex cursor-pointer items-center gap-2 text-sm text-muted-foreground"><Switch checked={banner.active === 1} disabled={busy} aria-label={`Mostrar ${name} na página inicial`}
              onCheckedChange={active => quiet(send({ action: "active", id: banner.id, active }, active ? "Slide visível na página inicial." : "Slide oculto.", banners.map(b => b.id === banner.id ? { ...b, active: active ? 1 : 0 } : b)))}/> Mostrar</label>
            <Button variant="ghost" size="icon-sm" disabled={busy || i === 0} onClick={() => reorder(i, i - 1)} aria-label={`Mover ${name} para antes`} title="Mover para antes"><ArrowUp/></Button>
            <Button variant="ghost" size="icon-sm" disabled={busy || i === banners.length - 1} onClick={() => reorder(i, i + 1)} aria-label={`Mover ${name} para depois`} title="Mover para depois"><ArrowDown/></Button>
            {!intro && <>
              <Button variant="ghost" size="icon-sm" disabled={busy} onClick={() => setEditing({ id: banner.id, title: banner.title, imageUrl: banner.image_url, mobileImageUrl: banner.mobile_image_url, linkUrl: banner.link_url ?? "" })} aria-label={`Editar ${name}`} title="Editar"><Pencil/></Button>
              <Button variant="ghost" size="icon-sm" disabled={busy} onClick={() => setRemoving(banner)} aria-label={`Remover ${name}`} title="Remover"><Trash2/></Button>
            </>}
          </div>
        </li>;
      })}</ol>
      {images.length === 0 && <EmptyState inset icon={Images} title="Nenhum banner enviado ainda." description={<>Use <b>Adicionar banner</b> para colocar a primeira imagem no carrossel.</>} className="border-t"/>}
    </Surface></Reveal>
    {editing && <BannerDialog key={editing.id ?? "new"} banner={editing} storage={data.storage} onClose={() => setEditing(null)}
      onSave={async banner => { await send({ action: "save", ...banner, linkUrl: banner.linkUrl.trim() }, banner.id ? "Banner atualizado." : "Banner adicionado ao carrossel."); setEditing(null); }}/>}
    <Confirm open={Boolean(removing)} onOpenChange={open => { if (!open) setRemoving(null); }} destructive title="Remover este banner?" action="Remover banner"
      description={<>O banner <b>{removing?.title}</b> sai do carrossel da página inicial.</>}
      onConfirm={() => { if (removing) quiet(send({ action: "delete", id: removing.id }, "Banner removido.")); setRemoving(null); }}/>
  </Page>;
}
