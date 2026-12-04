// Home page of the store: what Pokéttox is, why join, the events calendar and the usual questions.
import Link from "next/link";
import { CalendarDays, Check, FlaskConical, Layers, MessageCircle, MonitorSmartphone, Plus, UserRound, Vault } from "lucide-react";
import { getParticipant } from "@/lib/participant-auth";
import { siteData } from "@/lib/site";
import Calendar from "./home/calendar";
import { SiteFooter, SiteHeader } from "./site-chrome";

export const dynamic = "force-dynamic";

const STEPS = [
  ["Crie sua conta e confirme o WhatsApp", "O número confirmado liga os seus votos no grupo ao seu perfil aqui no site."],
  ["Dê o lance na enquete", "Cada carta sai no grupo com fotos e uma enquete de cinco valores. O último valor é o arremate."],
  ["Pague e deixe no cofre", "No encerramento, o site mostra o que você arrematou e o que falta pagar. Carta paga fica guardada no seu cofre."],
  ["Peça o envio quando quiser", "Junte cartas de vários leilões e pague um frete só, por PAC ou SEDEX, com seguro."],
];
const CARD_BENEFITS = [
  ["Frente e verso antes do lance", "Toda carta é publicada com foto dos dois lados. Algumas também levam vídeo."],
  ["Valor de referência à vista", "O título da enquete traz o preço da Liga nas cartas avulsas e do eBay nas graduadas."],
  ["Avulsas e graduadas", "Cartas em vários idiomas, com a condição informada, e graduadas PSA, BGS e CGC com a nota."],
  ["Uma regra só, igual para todos", "Leva a carta quem votou primeiro no maior valor. O horário de encerramento é avisado antes."],
];
const SITE_BENEFITS = [
  ["Cofre", "A loja guarda as cartas que você já pagou. Você escolhe quando recebê-las."],
  ["Arremates e pendências em um lugar", "Nada de rolar o histórico do grupo: cada carta arrematada aparece com o valor e a situação do pagamento."],
  ["Frete calculado na hora", "Escolha as cartas do cofre e veja PAC e SEDEX com seguro pelo valor que você pagou nelas."],
  ["Cada voto fica registrado", "Os lances são gravados com o horário do WhatsApp, então qualquer resultado pode ser conferido."],
];
const FAQ: [string, string[]][] = [
  ["Como eu participo de um leilão?", ["Entre no grupo da Pokéttox no WhatsApp. Na data marcada, o robô da loja publica as cartas, uma por uma, cada uma com sua enquete. Para dar um lance, vote no valor que você aceita pagar."]],
  ["Preciso ter conta no site para dar lance?", ["Não. O voto no grupo já vale. A conta serve para você acompanhar o que arrematou, ver o que falta pagar, guardar cartas no cofre e pedir o envio.",
    "Se você votou antes de criar a conta, nada se perde: ao confirmar o seu WhatsApp, o histórico daquele número passa a aparecer no seu perfil."]],
  ["Como sei se arrematei uma carta?", ["Ganha quem votou primeiro no maior valor que recebeu voto. No horário de encerramento o resultado sai no grupo e a carta aparece na sua conta, em Cofre, como pagamento pendente."]],
  ["Posso mudar o meu voto?", ["Vale o voto que estiver marcado no momento do encerramento. Votos feitos depois do horário não contam, mesmo que o WhatsApp ainda aceite o toque."]],
  ["Como pago o que arrematei?", ["Depois do encerramento, a equipe envia a cobrança pelo WhatsApp. Quando o pagamento é confirmado, a carta sai das pendências e entra no seu cofre.",
    "Quem fica com pagamento vencido não tem os lances considerados até regularizar."]],
  ["O que é o cofre?", ["É onde ficam as cartas que você já pagou e ainda não pediu para receber. Elas permanecem guardadas na loja, e você pode juntar as de vários leilões antes de pedir um envio."]],
  ["Como funciona o envio?", ["No cofre, marque as cartas e escolha o endereço. O site calcula PAC e SEDEX com seguro pelo valor pago nas cartas, mais R$ 4,00 de preparação. O frete é pago por PIX ou cartão, e o código de rastreio aparece na sua conta quando a etiqueta é emitida."]],
];

export default async function Home({ searchParams }: { searchParams: Promise<{ exemplo?: string }> }) {
  const forceSample = (await searchParams).exemplo === "1";
  // The page still opens if the database is unreachable: without events (siteData answers empty), and as a visitor.
  const [participant, site] = await Promise.all([getParticipant().catch(() => null), siteData(forceSample)]);
  const { numbers } = site, signedIn = Boolean(participant);
  const facts = [[numbers.members, "pessoas no grupo"], [numbers.auctions, numbers.auctions === 1 ? "leilão realizado" : "leilões realizados"], [numbers.cards, numbers.cards === 1 ? "carta arrematada" : "cartas arrematadas"]]
    .filter(([n]) => Number(n) > 0) as [number, string][];
  const bids = [["R$ 400", 3], ["R$ 420", 2], ["R$ 440", 4], ["R$ 460", 1], ["R$ 480 (arremate)", 1]] as const;
  const account = signedIn ? <Link className="st-btn st-btn-primary" href="/conta/cofre"><Vault size={18}/> Abrir meu cofre</Link>
    : <Link className="st-btn st-btn-primary" href="/conta/cadastro">Criar minha conta</Link>;
  return <>
    <SiteHeader sections nav={[{ href: "#como-funciona", label: "Como funciona" }, { href: "#vantagens", label: "Vantagens" }, { href: "#calendario", label: "Calendário" }, { href: "#duvidas", label: "Dúvidas" }]}>
      {signedIn ? <>
        <Link className="st-btn st-btn-quiet st-btn-small" href="/conta/perfil"><UserRound size={16}/> Perfil</Link>
        <Link className="st-btn st-btn-primary st-btn-small" href="/conta/cofre"><Vault size={16}/> Cofre</Link>
      </> : <>
        <Link className="st-btn st-btn-quiet st-btn-small" href="/conta/entrar">Entrar</Link>
        <Link className="st-btn st-btn-primary st-btn-small" href="/conta/cadastro">Criar conta</Link>
      </>}
    </SiteHeader>
    <main>
      <section className="st-wrap st-hero">
        <div>
          <h1 className="st-hero-title">Leilões de cartas Pokémon no WhatsApp. O que você arremata fica registrado aqui.</h1>
          <p className="st-hero-lead">Na Pokéttox o lance é um voto na enquete do grupo. O site mostra o que você arrematou e o que falta pagar, guarda suas cartas no cofre e envia quando você pedir.</p>
          <div className="st-hero-actions">
            {account}
            {site.groupUrl && <a className="st-btn st-btn-gold" href={site.groupUrl} target="_blank" rel="noopener noreferrer"><MessageCircle size={18}/> Entrar no grupo</a>}
            <a className="st-btn st-btn-quiet" href="#calendario"><CalendarDays size={18}/> Ver o calendário</a>
          </div>
          {facts.length > 0 && <ul className="st-hero-facts">{facts.map(([n, label]) => <li key={label}><b>{n.toLocaleString("pt-BR")}</b>{label}</li>)}</ul>}
        </div>
        {/* Decorative: how a bid looks in the group and where the winning one ends up. */}
        <div className="st-poll-stage" aria-hidden="true">
          <span className="st-poll-day">Hoje</span>
          <div className="st-poll">
            <p className="st-poll-from">Pokéttox · Leilões</p>
            <p className="st-poll-title">EN · Charizard ex 199/165 (NM) - Liga R$ 620</p>
            <p className="st-poll-hint">Selecione uma opção</p>
            <ul className="st-poll-options">{bids.map(([label, votes], i) => <li key={label} className={`st-poll-option${i === 4 ? " is-mine" : ""}`}>
              <span className="st-poll-check">{i === 4 && <Check size={13} strokeWidth={3.5}/>}</span><span>{label}</span><span className="st-poll-count">{votes}</span>
              <span className="st-poll-bar"><i style={{ "--fill": `${votes * 25}%`, "--i": i } as React.CSSProperties}/></span>
            </li>)}</ul>
            <p className="st-poll-time">20:04</p>
          </div>
          <div className="st-poll-link"/>
          <div className="st-won">
            <span className="st-won-icon"><Vault size={23}/></span>
            <div><strong>Charizard ex 199/165</strong><span>Arrematada por você · no cofre</span></div>
            <span className="st-won-value">R$ 480</span>
          </div>
        </div>
      </section>

      <section className="st-wrap st-section" id="como-funciona" aria-labelledby="como-titulo">
        <h2 className="st-section-title" id="como-titulo">Do lance à entrega, em quatro passos</h2>
        <ol className="st-steps">{STEPS.map(([title, text]) => <li key={title} className="st-step"><h3>{title}</h3><p>{text}</p></li>)}</ol>
      </section>

      <section className="st-wrap st-section" id="vantagens" aria-labelledby="vantagens-titulo">
        <h2 className="st-section-title" id="vantagens-titulo">O que o grupo oferece</h2>
        <p className="st-section-lead">Leilões e vendas diretas de cartas avulsas e graduadas, com um sistema que cuida do que vem depois do lance.</p>
        <div className="st-benefits">
          <div className="st-benefit-group is-cards">
            <h3><Layers size={24} aria-hidden="true"/> Nas cartas</h3>
            <ul className="st-benefit-list">{CARD_BENEFITS.map(([title, text]) => <li key={title}><strong>{title}</strong><span>{text}</span></li>)}</ul>
          </div>
          <div className="st-benefit-group is-site">
            <h3><MonitorSmartphone size={24} aria-hidden="true"/> No site</h3>
            <ul className="st-benefit-list">{SITE_BENEFITS.map(([title, text]) => <li key={title}><strong>{title}</strong><span>{text}</span></li>)}</ul>
          </div>
        </div>
      </section>

      <section className="st-wrap st-section" id="calendario" aria-labelledby="calendario-titulo">
        <div className="st-calendar-head">
          <div>
            <h2 className="st-section-title" id="calendario-titulo">Calendário de eventos</h2>
            <p className="st-section-lead">As cartas são publicadas no grupo no horário de início, e os lances fecham no horário de encerramento. Horários de Brasília.</p>
          </div>
          {site.sample && <span className="st-sample"><FlaskConical size={15} aria-hidden="true"/> Datas de exemplo</span>}
        </div>
        {site.sample && <p className="st-sample-box" style={{ marginTop: 22 }}><FlaskConical size={17} aria-hidden="true"/><span>Estes eventos são fictícios e mostram como o calendário fica preenchido. Eles somem sozinhos quando o primeiro leilão for programado no painel da equipe.</span></p>}
        <Calendar events={site.events} now={site.now}/>
      </section>

      <div className="st-wrap"><section className="st-join" aria-labelledby="cadastro-titulo">
        <div>
          <h2 id="cadastro-titulo">{signedIn ? "Sua conta já está pronta" : "Cadastre-se antes do próximo leilão"}</h2>
          <p>{signedIn ? "Acompanhe seus arremates e pendências no cofre e mantenha seus endereços em dia no perfil."
            : "Leva um minuto: nome, e-mail e o WhatsApp que você usa no grupo. Depois é só confirmar o número para os seus lances aparecerem na conta."}</p>
        </div>
        <div className="st-join-actions">
          {signedIn ? <>
            <Link className="st-btn st-btn-gold" href="/conta/cofre"><Vault size={18}/> Ir para o cofre</Link>
            <Link className="st-btn st-btn-quiet" href="/conta/perfil">Ver meu perfil</Link>
          </> : <>
            <Link className="st-btn st-btn-gold" href="/conta/cadastro">Criar minha conta</Link>
            <Link className="st-btn st-btn-quiet" href="/conta/entrar">Já tenho conta</Link>
          </>}
        </div>
      </section></div>

      <section className="st-wrap st-section" id="duvidas" aria-labelledby="duvidas-titulo">
        <h2 className="st-section-title" id="duvidas-titulo">Dúvidas frequentes</h2>
        <div className="st-faq">{FAQ.map(([question, answer]) => <details key={question}>
          <summary>{question}<Plus size={20} aria-hidden="true"/></summary>
          {answer.map(text => <p key={text}>{text}</p>)}
        </details>)}</div>
      </section>
    </main>
    <SiteFooter/>
  </>;
}
