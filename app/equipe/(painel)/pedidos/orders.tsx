"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, CircleAlert, CircleCheck, Clock3, Database, Download, ExternalLink, FileText, LoaderCircle, Package, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { money, type Customer } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { Avatar, EmptyState, Notice, Page, PageHeader, PillTabs, Reveal, Surface } from "../panel-kit";
import { Badge, ErrorBox, Loading, type Tone } from "../panel-ui";

type Order = { id: string; customer: Customer; mode: string; service: string | null; total_cents: number | null; status: string; created_at: number; paid_at: number | null; paid_by: string | null; capture_method: string | null; shipment_status: string | null; superfrete_id: string | null; tracking: string | null; print_url: string | null; shipment_error: string | null };
const STATUS: Record<string, [string, Tone]> = { no_cofre: ["No cofre", "info"], aguardando_pagamento: ["Aguardando pagamento", "live"], pago_pronto_envio: ["Pago / pronto para envio", "good"] };
const FILTERS = [{ value: "all", label: "Todos" }, { value: "no_cofre", label: "Cofre" }, { value: "aguardando_pagamento", label: "Aguardando" }, { value: "pago_pronto_envio", label: "Prontos para envio" }] as const;

function ShipmentStatus({ order, busy, onRetry }: { order: Order; busy: boolean; onRetry: (id: string) => void }) {
  if (!order.shipment_status) return <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"><Check className="size-4" aria-hidden="true"/> Registrado</span>;
  const issued = order.shipment_status === "issued";
  const attention = order.shipment_status === "attention" || order.shipment_status === "creating";
  const Icon = issued ? CircleCheck : attention ? CircleAlert : Clock3;
  return <div className={cn("grid gap-2.5 rounded-xl border p-3 text-sm whitespace-normal", issued ? "border-emerald-500/30 bg-emerald-500/8" : attention ? "border-amber-500/30 bg-amber-500/8" : "border-primary/20 bg-primary/6")}>
    <div className={cn("flex items-center gap-2 font-semibold", issued ? "text-emerald-700 dark:text-emerald-300" : attention ? "text-amber-700 dark:text-amber-300" : "text-primary")}>
      <Icon className="size-4 shrink-0" aria-hidden="true"/>{issued ? "Etiqueta emitida" : attention ? "Conferir etiqueta" : "Etiqueta pendente"}
    </div>
    {issued ? <>
      {order.tracking && <p className="grid text-xs text-muted-foreground"><span>Rastreio</span><code className="font-sans text-sm font-medium break-all text-foreground">{order.tracking}</code></p>}
      {order.print_url && <Button asChild variant="outline" size="sm"><a href={order.print_url} target="_blank" rel="noopener noreferrer"><FileText aria-hidden="true"/> Abrir etiqueta</a></Button>}
    </> : <>
      {order.shipment_error && <p className="leading-relaxed text-muted-foreground">{order.shipment_error}</p>}
      {order.superfrete_id && <p className="grid text-xs text-muted-foreground"><span>Pedido SuperFrete</span><code className="font-sans text-sm font-medium break-all text-foreground">{order.superfrete_id}</code></p>}
      <div className="grid gap-1">
        {(order.superfrete_id || order.shipment_status === "waiting_payment") && <Button size="sm" className="h-auto min-h-8 py-1.5 whitespace-normal" disabled={busy} onClick={() => onRetry(order.id)}>{busy ? <LoaderCircle className="animate-spin" aria-hidden="true"/> : <RefreshCw aria-hidden="true"/>}Verificar e emitir etiqueta</Button>}
        <Button asChild variant="ghost" size="sm"><a href="https://web.superfrete.com/" target="_blank" rel="noopener noreferrer">Abrir SuperFrete <ExternalLink aria-hidden="true"/></a></Button>
      </div>
    </>}
  </div>;
}

export default function Orders() {
  const [storageBytes, setStorageBytes] = useState<number | null>(null);
  const [orders, setOrders] = useState<Order[]>([]), [error, setError] = useState(""), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [filter, setFilter] = useState<string>("all"), [confirm, setConfirm] = useState<Order | null>(null), [cursor, setCursor] = useState<number | null>(null), [ready, setReady] = useState(false), [authorized, setAuthorized] = useState(false);
  const load = useCallback(async (before?: number) => {
    setLoading(true); setError("");
    try {
      const res = await fetch(`/api/staff/orders${before ? `?before=${before}` : ""}`);
      const data = await res.json() as { error?: string; orders: Order[]; nextCursor: number | null; shippingReady: boolean; storageBytes: number | null };
      if (!res.ok) throw new Error(data.error);
      setAuthorized(true); setOrders(prev => before ? [...prev, ...data.orders] : data.orders); setCursor(data.nextCursor); setReady(data.shippingReady);
      setStorageBytes(typeof data.storageBytes === "number" && Number.isFinite(data.storageBytes) && data.storageBytes >= 0 ? data.storageBytes : null);
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar."); } finally { setLoading(false); }
  }, []);
  useEffect(() => { const task = setTimeout(() => void load(), 0); return () => clearTimeout(task); }, [load]);
  async function paid() {
    if (!confirm || busy) return;
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/staff/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: confirm.id, action: "confirm_payment" }) });
      const data = await res.json() as { error?: string };
      if (!res.ok) throw new Error(data.error);
      setConfirm(null); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao confirmar."); } finally { setBusy(false); }
  }
  async function retryLabel(id: string) {
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/staff/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action: "retry_label" }) });
      const data = await res.json() as { error?: string };
      if (!res.ok) throw new Error(data.error);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível verificar a etiqueta."); } finally { setBusy(false); }
  }
  const visible = orders.filter(o => filter === "all" || o.status === filter);
  return <Page>
    <PageHeader title="Pedidos" description="Pedidos de envio feitos pelos clientes a partir do cofre: pagamento do frete e etiqueta. A InfinitePay confirma os recebimentos automaticamente.">
      {authorized && <>
        <Button variant="outline" size="icon" onClick={() => load()} disabled={loading} aria-label="Atualizar pedidos" title="Atualizar pedidos"><RefreshCw className={loading ? "animate-spin" : ""}/></Button>
        <Button asChild><a href="/api/staff/spreadsheet"><Download/> Planilha de pagos</a></Button>
      </>}
    </PageHeader>
    {!confirm && <ErrorBox>{error}</ErrorBox>}
    {loading && !authorized && <Loading/>}
    {authorized && <>
      {!ready && <Notice tone="warn" icon={CircleAlert}>
        <details><summary className="cursor-pointer font-semibold">Falta configurar o SuperFrete</summary>
          <p className="mt-2">A cotação será liberada depois de configurar o token, o CEP de origem e o peso e as dimensões da embalagem. O seguro usa o valor declarado das cartas e a tarifa da transportadora.</p>
          <p className="mt-2">Os registros do cofre já podem ser usados. Nenhum preço fictício será apresentado ao cliente.</p>
        </details>
      </Notice>}
      <Reveal delay={0.05} className="grid gap-4">
        <PillTabs value={filter} onChange={setFilter} items={FILTERS} label="Filtrar pedidos por status"/>
        {visible.length === 0 ? (loading ? <Loading what="Carregando solicitações…"/> : <EmptyState icon={Package} title="Nenhuma solicitação nesta categoria" description="Os pedidos de envio que os clientes fazem no cofre aparecem aqui."/>) : <Surface flush aria-label="Pedidos">
          <Table className="min-w-[1000px] table-fixed">
            <TableHeader><TableRow><TableHead className="w-[22%]">Cliente</TableHead><TableHead className="w-[13%]">Telefone</TableHead><TableHead className="w-[10%]">Modalidade</TableHead><TableHead className="w-[9%]">Valor</TableHead><TableHead className="w-[20%]">Status</TableHead><TableHead className="w-[26%]">Ação / etiqueta</TableHead></TableRow></TableHeader>
            <TableBody>{visible.map(o => {
              const [label, tone] = STATUS[o.status] ?? [o.status, "neutral" as Tone];
              return <TableRow key={o.id} className="align-top">
                <TableCell className="whitespace-normal">
                  <div className="flex items-start gap-3"><Avatar name={o.customer.name}/>
                    <div className="min-w-0">
                      <p className="font-semibold break-words">{o.customer.name}</p>
                      <p className="text-xs text-muted-foreground">{new Date(o.created_at).toLocaleDateString("pt-BR")}</p>
                      <details className="mt-1"><summary className="cursor-pointer text-xs font-semibold text-primary">Ver dados</summary>
                        <p className="mt-2 text-xs leading-relaxed break-words text-muted-foreground">CPF: {o.customer.cpf}<br/>{o.customer.street}, {o.customer.number}<br/>{o.customer.complement}<br/>{o.customer.district} · {o.customer.city}/{o.customer.state}<br/>CEP: {o.customer.cep}<br/>{o.id}</p>
                      </details>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="tabular-nums">{o.customer.phone}</TableCell>
                <TableCell className="whitespace-normal">{o.service || "Cofre"}</TableCell>
                <TableCell className="font-semibold tabular-nums">{o.total_cents !== null ? money(o.total_cents) : "—"}</TableCell>
                <TableCell className="whitespace-normal"><Badge tone={tone} pulse={false} className="whitespace-normal">{label}</Badge>{o.paid_by === "InfinitePay" && <span className="mt-1.5 block text-xs text-muted-foreground">InfinitePay · {o.capture_method === "pix" ? "PIX" : "Cartão"}</span>}</TableCell>
                <TableCell className="whitespace-normal">{o.status === "aguardando_pagamento" ? <Button size="sm" className="h-auto min-h-9 py-1.5 whitespace-normal" onClick={() => setConfirm(o)}><Check/> Confirmar pagamento</Button> : <ShipmentStatus order={o} busy={busy} onRetry={retryLabel}/>}</TableCell>
              </TableRow>;
            })}</TableBody>
          </Table>
        </Surface>}
        {cursor && <Button variant="outline" className="justify-self-start" disabled={loading} onClick={() => load(cursor)}>Carregar mais</Button>}
        <p className="text-xs leading-relaxed text-muted-foreground">A planilha inclui todos os pedidos pagos e prontos para envio, com nome, telefone, PAC ou SEDEX e status. Compatível com Excel e Google Sheets.</p>
      </Reveal>
      <Surface aria-label="Armazenamento do banco" bodyClassName="flex flex-wrap items-center gap-x-6 gap-y-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border bg-background text-muted-foreground"><Database className="size-[18px]" aria-hidden="true"/></span>
        <div className="min-w-0 flex-1 basis-64"><p className="text-sm font-semibold">Armazenamento do banco</p><p className="text-xs leading-relaxed text-muted-foreground">Banco Postgres no Neon. O limite de armazenamento depende do plano contratado no Neon.</p></div>
        {storageBytes !== null ? <div className="sm:text-right">
          <p className="panel-display text-xl font-semibold tabular-nums">{(storageBytes / 1_000_000).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MB usados</p>
          <p className="text-xs text-muted-foreground tabular-nums">{storageBytes.toLocaleString("pt-BR")} bytes · Medido ao carregar os pedidos.</p>
        </div> : <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">A medição não está disponível neste momento. Atualize os pedidos para tentar novamente.</p>}
      </Surface>
    </>}
    <Dialog open={!!confirm} onOpenChange={open => { if (!open && !busy) setConfirm(null); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>O pagamento foi recebido?</DialogTitle><DialogDescription>Confira o recebimento de {confirm?.total_cents != null ? money(confirm.total_cents) : ""} de {confirm?.customer.name}. Esta ação libera o pedido e o inclui na planilha de pagos.</DialogDescription></DialogHeader>
        <ErrorBox>{error}</ErrorBox>
        <DialogFooter><Button className="w-full" disabled={busy} onClick={paid}>{busy ? <LoaderCircle className="animate-spin"/> : <Check/>} Recebimento conferido, confirmar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </Page>;
}
