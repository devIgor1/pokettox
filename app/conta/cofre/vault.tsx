"use client";
// Cofre: what the participant won, what is still to pay, the cards kept by the store and the shipments asked for.
import Link from "next/link";
import { useState } from "react";
import { CalendarDays, ChevronDown, CircleAlert, Clock3, CreditCard, Layers, LoaderCircle, MapPin, MessageCircle, PackageCheck, Truck, Vault as VaultIcon } from "lucide-react";
import PaymentPanel from "@/app/payment-panel";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cardState, formatMoney } from "@/lib/auction";
import { money, type Quote } from "@/lib/domain";
import { spParts } from "@/lib/time";
import type { VaultCard, VaultShipment } from "@/lib/vault";
import { AccountFrame, SampleBox, dayText, errorText, formatPhone, send, useAccount, type Account } from "../account";

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const sum = (cards: VaultCard[]) => cards.reduce((total, card) => total + card.amount_cents, 0);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const DAY = 86_400_000;
const STATE: Record<VaultCard["state"], [string, string]> = { pending: ["Pagamento pendente", "is-warn"], vault: ["No cofre", "is-next"], shipping: ["Envio pedido", ""], shipped: ["Enviada", "is-good"] };

function CardArt({ card }: { card: VaultCard }) {
  return <div className="ac-card-art">
    {/* eslint-disable-next-line @next/next/no-img-element -- stored photo shown as uploaded */}
    {card.front_url ? <img src={card.front_url} alt="" loading="lazy"/> : <Layers size={34} aria-hidden="true"/>}
    <span>{cardState(card)}</span>
  </div>;
}

/** A card in a list: the name first, then what tells it apart (grade or condition, and its number). */
function CardLine({ card, tag }: { card: VaultCard; tag?: boolean }) {
  const details = [cardState(card), card.number && `nº ${card.number}`].filter(Boolean).join(" · ");
  return <div><strong>{card.name}</strong><small>{tag && <span className={`st-tag ${STATE[card.state][1]}`}>{STATE[card.state][0]}</span>}{details && <span>{details}</span>}</small></div>;
}

/** What is owed for one auction. Closed, it says how much and until when; opened, it lists the cards. */
function PendingAuction({ cards, now }: { cards: VaultCard[]; now: number }) {
  const [{ auction_name, ends_at, due_at }] = cards, late = due_at !== null && due_at < now;
  const left = due_at === null ? null : Math.ceil((due_at - now) / DAY);
  return <details className={`ac-due${late ? " is-late" : ""}`}>
    <summary>
      <span className="ac-due-flag"><CircleAlert size={16} aria-hidden="true"/> {late ? "Pagamento em atraso" : "Pagamento pendente"}</span>
      <span className="ac-due-auction"><strong>{auction_name}</strong>{ends_at && <small>Leilão encerrado em {dayText(spParts(ends_at).date)}</small>}</span>
      {due_at !== null && <span className="ac-due-limit"><small>Pagar até</small><b>{dayText(spParts(due_at).date)}</b>
        <em>{late ? "Prazo vencido" : left === 0 || left === 1 ? "Vence em menos de 1 dia" : `Faltam ${left} dias`}</em></span>}
      <span className="ac-due-total"><small>Total a pagar</small><b>{formatMoney(sum(cards))}</b></span>
      <span className="ac-due-toggle">{count(cards.length, "carta arrematada", "cartas arrematadas")} <ChevronDown size={16} aria-hidden="true"/></span>
    </summary>
    <ul className="ac-rows">{cards.map(card => <li key={card.id} className="ac-row"><CardLine card={card}/><span className="ac-row-value">{formatMoney(card.amount_cents)}</span></li>)}</ul>
  </details>;
}

/** Step by step: address, freight, confirmation, then the payment of the freight. */
function ShippingDialog({ cards, account, onClose }: { cards: VaultCard[]; account: Account; onClose: (changed: boolean) => void }) {
  const { participant, addresses, config } = account, declared = sum(cards);
  const [addressId, setAddressId] = useState(addresses.find(a => a.is_default)?.id ?? addresses[0]?.id ?? "");
  const [quotes, setQuotes] = useState<Quote[]>([]), [chosen, setChosen] = useState("");
  const [busy, setBusy] = useState(""), [error, setError] = useState("");
  const [order, setOrder] = useState<{ id: string; key: string; status: string } | null>(null);
  const [key] = useState(() => crypto.randomUUID());
  const address = addresses.find(a => a.id === addressId), quote = quotes.find(q => q.id === chosen);
  const missing = !participant.cpf || !participant.name ? "Preencha seu nome e CPF no perfil: a transportadora exige esses dados na etiqueta."
    : !addresses.length ? "Cadastre um endereço de entrega no perfil para pedir o envio." : "";
  async function calculate() {
    if (!address || busy) return;
    setBusy("quote"); setError(""); setQuotes([]); setChosen("");
    try {
      const result = await send<{ quotes: Quote[] }>("/api/quotes", "POST", { cep: address.cep, declaredValue: declared / 100 });
      setQuotes(result.quotes); setChosen(result.quotes[0]?.id ?? "");
    } catch (e) { setError(errorText(e)); } finally { setBusy(""); }
  }
  async function confirm() {
    if (!quote || busy) return;
    setBusy("order"); setError("");
    try { setOrder(await send<{ id: string; key: string; status: string }>("/api/account/shipments", "POST", { awardIds: cards.map(c => c.id), addressId, quoteId: quote.id }, { "Idempotency-Key": key })); }
    catch (e) { setError(errorText(e)); } finally { setBusy(""); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(Boolean(order)); }}>
    <DialogContent className="ac-dialog">
      {order ? <>
        <DialogHeader><DialogTitle>{order.status === "pago_pronto_envio" ? "Frete pago" : "Envio pedido"}</DialogTitle>
          <DialogDescription>{order.status === "pago_pronto_envio" ? "A equipe vai preparar o pacote. O código de rastreio aparece aqui no cofre."
            : `${count(cards.length, "carta separada", "cartas separadas")} para ${address?.city}/${address?.state}. Falta pagar o frete de ${quote ? money(quote.totalCents) : ""} para a equipe preparar o pacote.`}</DialogDescription></DialogHeader>
        {order.status !== "pago_pronto_envio" && (config.paymentReady
          ? <PaymentPanel id={order.id} accessKey={order.key} onPaid={() => setOrder(o => o ? { ...o, status: "pago_pronto_envio" } : o)}/>
          : <p className="info-box"><MessageCircle size={20}/><span>{config.paymentInstructions}</span></p>)}
        <div className="ac-dialog-actions"><button type="button" className="st-btn st-btn-quiet" onClick={() => onClose(true)}>{order.status === "pago_pronto_envio" ? "Fechar" : "Pagar depois"}</button></div>
      </> : <>
        <DialogHeader><DialogTitle>Pedir envio</DialogTitle>
          <DialogDescription>{count(cards.length, "carta", "cartas")} do cofre, com seguro pelo valor pago: {formatMoney(declared)}.</DialogDescription></DialogHeader>
        {missing ? <>
          <p className="notice-box">{missing}</p>
          <div className="ac-dialog-actions"><Link className="st-btn st-btn-primary" href="/conta/perfil">Ir para o perfil</Link></div>
        </> : <>
          <div className="ac-dialog-step">
            <h3>Para onde enviamos?</h3>
            {addresses.map(a => <label key={a.id} className="ac-choice">
              <input type="radio" name="address" checked={a.id === addressId} onChange={() => { setAddressId(a.id); setQuotes([]); setChosen(""); setError(""); }}/>
              <span><strong>{a.label}</strong>{a.recipient} · {a.street}, {a.number}{a.complement ? `, ${a.complement}` : ""}<br/>{a.district} · {a.city}/{a.state} · CEP {a.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")}</span>
            </label>)}
            <p className="ac-note" style={{ marginTop: 10 }}><Link className="ac-link" href="/conta/perfil"><MapPin size={14}/> Editar endereços no perfil</Link></p>
          </div>
          <div className="ac-dialog-step">
            <h3>Como enviamos?</h3>
            {!config.shippingReady && <p className="notice-box" style={{ marginTop: 0 }}>O cálculo do frete pelo site ainda está sendo configurado pela loja. Enquanto isso, combine o envio com a equipe pelo WhatsApp; suas cartas continuam guardadas no cofre.</p>}
            {quotes.length === 0 ? <button type="button" className="st-btn st-btn-quiet" onClick={calculate} disabled={Boolean(busy) || !config.shippingReady}>
              {busy === "quote" ? <LoaderCircle className="spin" size={17}/> : <Truck size={17}/>} {busy === "quote" ? "Consultando a transportadora…" : "Calcular frete"}
            </button> : <>
              {quotes.map(q => <label key={q.id} className="ac-choice">
                <input type="radio" name="freight" checked={q.id === chosen} onChange={() => setChosen(q.id)}/>
                <span><strong>{q.service}</strong>{q.days ? `Até ${q.days} dias úteis depois da postagem` : "Prazo informado pela transportadora"}</span><b>{money(q.totalCents)}</b>
              </label>)}
              {quote && <div className="cost-breakdown">
                <div><span>Frete {quote.service}</span><span>{money(quote.baseCents)}</span></div>
                <div><span>Seguro das cartas</span><span>{money(quote.insuranceCents)}</span></div>
                <div><span>Preparação do envio</span><span>{money(400)}</span></div>
                <div className="total"><strong>Total do envio</strong><strong>{money(quote.totalCents)}</strong></div>
              </div>}
              <p className="ac-note">A cotação vale por 15 minutos.</p>
            </>}
          </div>
          {error && <p className="error-box" role="alert">{error}</p>}
          <div className="ac-dialog-actions">
            <button type="button" className="st-btn st-btn-quiet" onClick={() => onClose(false)} disabled={Boolean(busy)}>Voltar</button>
            <button type="button" className="st-btn st-btn-primary" onClick={confirm} disabled={!quote || Boolean(busy)}>{busy === "order" ? <LoaderCircle className="spin" size={17}/> : <PackageCheck size={17}/>} {busy === "order" ? "Registrando…" : "Pedir envio"}</button>
          </div>
        </>}
      </>}
    </DialogContent>
  </Dialog>;
}

function Shipment({ shipment: s, account, reload }: { shipment: VaultShipment; account: Account; reload: () => Promise<void> }) {
  const [paying, setPaying] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const waiting = s.status === "aguardando_pagamento", sent = s.shipment_status === "issued";
  const [label, tone] = waiting ? ["Aguardando o pagamento do frete", "is-warn"] : sent ? ["Enviado", "is-good"] : ["Frete pago · em preparação", "is-next"];
  async function cancel() {
    if (!window.confirm("Cancelar este pedido de envio? As cartas voltam para o cofre.")) return;
    setBusy(true); setError("");
    try { await send(`/api/account/shipments/${s.id}`, "DELETE"); await reload(); }
    catch (e) { setError(errorText(e)); setBusy(false); }
  }
  return <li className="ac-shipment">
    <div className="ac-shipment-top"><strong>{count(s.cards, "carta", "cartas")} para {s.city}/{s.state}</strong><span className={`st-tag ${tone}`}>{label}</span></div>
    <p>{s.service} · {s.total_cents !== null ? money(s.total_cents) : "—"} · pedido em {dayText(spParts(s.created_at).date)}
      {sent && s.tracking && <><br/>Rastreio: <b>{s.tracking}</b> · <a className="ac-link" href={`https://rastreamento.correios.com.br/app/index.php?objetos=${encodeURIComponent(s.tracking)}`} target="_blank" rel="noopener noreferrer">acompanhar nos Correios</a></>}</p>
    {waiting && !account.sample && <>
      {paying && s.key && (account.config.paymentReady ? <PaymentPanel id={s.id} accessKey={s.key} onPaid={() => void reload()}/> : <p className="info-box"><MessageCircle size={20}/><span>{account.config.paymentInstructions}</span></p>)}
      <div className="ac-shipment-actions">
        {!paying && <button type="button" className="ac-link" onClick={() => setPaying(true)}><CreditCard size={15}/> Pagar o frete</button>}
        <button type="button" className="ac-link is-danger" onClick={cancel} disabled={busy}>{busy ? "Cancelando…" : "Cancelar o envio"}</button>
      </div>
    </>}
    {error && <p className="error-box" role="alert">{error}</p>}
  </li>;
}

export default function Vault({ sample }: { sample: boolean }) {
  const { account, error, reload } = useAccount(sample);
  const [selected, setSelected] = useState<string[]>([]), [shipping, setShipping] = useState(false);
  const cards = account?.cards ?? [];
  const pending = cards.filter(c => c.state === "pending"), stored = cards.filter(c => c.state === "vault"), moving = cards.filter(c => c.state === "shipping");
  const picked = stored.filter(c => selected.includes(c.id));
  const auctions = [...new Set(cards.map(c => c.auction_id))];
  // One warning per auction, because each auction has its own deadline. The one that is due first comes first.
  const dues = [...new Set(pending.map(c => c.auction_id))].map(id => pending.filter(c => c.auction_id === id)).sort((a, b) => (a[0].due_at ?? 0) - (b[0].due_at ?? 0));
  const toggle = (id: string) => setSelected(now => now.includes(id) ? now.filter(x => x !== id) : [...now, id]);
  const participant = account?.participant;
  const firstName = participant?.name?.trim().split(/\s+/)[0];
  return <AccountFrame name={participant?.name} error={error} loading={!account}>
    {account && participant && <>
      <div className="ac-title-row"><div>
        <h1 className="ac-title">{firstName ? `Boas-vindas ao seu cofre, ${firstName}` : "Boas-vindas ao seu cofre"}</h1>
        <p className="ac-subtitle">O que você arrematou nos leilões do grupo: o que falta pagar, o que está guardado e o que já foi enviado.</p>
      </div></div>
      {account.sample && <SampleBox><b>Cartas de exemplo.</b> A loja ainda não tem leilões encerrados, então esta página mostra como o cofre fica preenchido. Os exemplos somem sozinhos quando o primeiro resultado for registrado.</SampleBox>}
      {!participant.phone && <p className="notice-box" style={{ margin: "0 0 22px", display: "flex", gap: 9 }}><Clock3 size={17} style={{ flexShrink: 0, marginTop: 4 }}/>
        <span>Seu WhatsApp {participant.pending_phone ? `${formatPhone(participant.pending_phone)} ` : ""}ainda não foi confirmado, então os lances que você der no grupo não aparecem aqui. <Link className="ac-link" href="/conta/perfil">Confirmar no perfil</Link></span></p>}

      <dl className="ac-figures">
        <div className="ac-figure"><dt><VaultIcon size={16} aria-hidden="true"/> No cofre</dt><dd>{count(stored.length, "carta", "cartas")}<small>{stored.length ? `${formatMoney(sum(stored))} em cartas guardadas` : "Nenhuma carta guardada"}</small></dd></div>
        <div className={`ac-figure${pending.length ? " is-due" : ""}`}><dt><Clock3 size={16} aria-hidden="true"/> A pagar</dt><dd>{formatMoney(sum(pending))}<small>{pending.length ? count(pending.length, "carta aguardando pagamento", "cartas aguardando pagamento") : "Nenhuma pendência"}</small></dd></div>
        <div className="ac-figure"><dt><Truck size={16} aria-hidden="true"/> Em envio</dt><dd>{count(moving.length, "carta", "cartas")}<small>{moving.length ? "Em pedidos de envio abertos" : "Nenhum envio em andamento"}</small></dd></div>
      </dl>

      <div className="ac-layout">
        <div className="ac-main">
          {dues.length > 0 && <section className="ac-dues" aria-labelledby="pending-title">
            <h2 id="pending-title" className="sr-only">Pagamentos pendentes</h2>
            {dues.map(group => <PendingAuction key={group[0].auction_id} cards={group} now={account.now}/>)}
            <p className="ac-note">{account.config.paymentInstructions} Assim que a equipe confirma, a carta passa para o cofre.</p>
          </section>}

          <section className="ac-panel" aria-labelledby="stored-title">
            <div className="ac-panel-head">
              <div><h2 id="stored-title">Guardadas no cofre</h2><p>Cartas pagas, guardadas na loja. Marque as que você quer receber e peça o envio.</p></div>
              {stored.length > 1 && <button type="button" className="ac-link" onClick={() => setSelected(picked.length === stored.length ? [] : stored.map(c => c.id))}>{picked.length === stored.length ? "Desmarcar todas" : "Marcar todas"}</button>}
            </div>
            <div className="ac-panel-body">
              {stored.length === 0 ? <p className="ac-empty">{cards.length ? "Nenhuma carta guardada agora. As cartas entram aqui quando o pagamento é confirmado." : "Seu cofre está vazio. As cartas que você arrematar nos leilões do grupo aparecem aqui depois do encerramento."}</p> : <>
                <ul className="ac-cards">{stored.map(card => <li key={card.id}><label className="ac-card">
                  <input type="checkbox" checked={selected.includes(card.id)} onChange={() => toggle(card.id)} aria-label={`Selecionar ${card.name}`}/>
                  <CardArt card={card}/>
                  <div className="ac-card-text"><strong title={card.name}>{card.name}</strong><small title={card.auction_name}>{card.auction_name}</small>
                    {card.number && <span className="ac-card-number">nº {card.number}</span>}<b>{formatMoney(card.amount_cents)}</b></div>
                </label></li>)}</ul>
                {picked.length > 0 && <div className="ac-select-bar">
                  <p><b>{count(picked.length, "carta marcada", "cartas marcadas")}</b><small>{account.sample ? "Cartas de exemplo: o envio fica disponível com cartas reais." : `Valor segurado: ${formatMoney(sum(picked))}`}</small></p>
                  <button type="button" className="st-btn st-btn-gold" onClick={() => setShipping(true)} disabled={account.sample} title={account.sample ? "Indisponível nas cartas de exemplo" : undefined}><Truck size={18}/> Pedir envio</button>
                </div>}
              </>}
            </div>
          </section>

          {account.shipments.length > 0 && <section className="ac-panel" aria-labelledby="shipments-title">
            <div className="ac-panel-head"><div><h2 id="shipments-title">Envios</h2><p>Pedidos de envio feitos a partir do cofre.</p></div></div>
            <div className="ac-panel-body"><ul className="ac-rows">{account.shipments.map(s => <Shipment key={s.id} shipment={s} account={account} reload={reload}/>)}</ul></div>
          </section>}

          {cards.length > 0 && <section className="ac-panel" aria-labelledby="history-title">
            <div className="ac-panel-head"><div><h2 id="history-title">Histórico de arremates</h2><p>Tudo o que você arrematou, por leilão.</p></div></div>
            <div className="ac-panel-body">{auctions.map(id => {
              const mine = cards.filter(c => c.auction_id === id);
              return <div key={id} className="ac-auction">
                <h3>{mine[0].auction_name}<small>{mine[0].ends_at ? `${dayText(spParts(mine[0].ends_at).date)} · ` : ""}{count(mine.length, "carta", "cartas")} · {formatMoney(sum(mine))}</small></h3>
                <ul className="ac-rows">{mine.map(card => <li key={card.id} className="ac-row"><CardLine card={card} tag/><span className="ac-row-value">{formatMoney(card.amount_cents)}</span></li>)}</ul>
              </div>;
            })}</div>
          </section>}
        </div>

        <aside className="ac-side">
          <section className="ac-panel" aria-labelledby="events-title">
            <div className="ac-panel-head"><h2 id="events-title">Próximos eventos</h2></div>
            <div className="ac-panel-body">
              {account.events.length === 0 ? <p className="ac-empty">Nenhum leilão programado no momento. As próximas datas são avisadas no grupo.</p>
                : <ul className="ac-side-list">{account.events.map(event => {
                  const { date, time } = spParts(event.starts_at);
                  return <li key={event.id}>
                    <div className="st-event-date"><b>{Number(date.slice(8))}</b><small>{MONTHS[Number(date.slice(5, 7)) - 1]}</small></div>
                    <div><strong>{event.name}</strong><span>{event.status === "running" ? "Acontecendo agora" : `às ${time.replace(":", "h")}`} · {count(event.cards, "carta", "cartas")}</span></div>
                  </li>;
                })}</ul>}
              <p className="ac-note"><Link className="ac-link" href="/#calendario"><CalendarDays size={15}/> Ver o calendário completo</Link></p>
            </div>
          </section>
          <section className="ac-panel" aria-labelledby="data-title">
            <div className="ac-panel-head"><h2 id="data-title">Seus dados de envio</h2></div>
            <div className="ac-panel-body">
              {(() => {
                const main = account.addresses.find(a => a.is_default) ?? account.addresses[0];
                return main ? <p className="ac-note" style={{ marginTop: 0 }}><b style={{ color: "#1c2b49" }}>{main.label}</b><br/>{main.street}, {main.number}{main.complement ? `, ${main.complement}` : ""}<br/>{main.district} · {main.city}/{main.state}</p>
                  : <p className="ac-empty">Nenhum endereço cadastrado. Você vai precisar de um para pedir o envio.</p>;
              })()}
              <p className="ac-note"><Link className="ac-link" href="/conta/perfil"><MapPin size={15}/> {account.addresses.length ? "Gerenciar endereços" : "Cadastrar endereço"}</Link></p>
            </div>
          </section>
        </aside>
      </div>
      {shipping && picked.length > 0 && <ShippingDialog cards={picked} account={account} onClose={changed => { setShipping(false); if (changed) { setSelected([]); void reload(); } }}/>}
    </>}
  </AccountFrame>;
}
