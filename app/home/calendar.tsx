"use client";
// Events of the home page: one box per auction, with the spoiler picture above the date and the details.
import { useState } from "react";
import { Layers } from "lucide-react";
import type { SiteEvent } from "@/lib/site";
import { spParts } from "@/lib/time";

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const WEEK_NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const FIRST = 6, RECENT = 3;
const hour = (ms: number) => spParts(ms).time.replace(":", "h").replace(/h00$/, "h");

/** What is coming (soonest first), then the last auctions that ended. `events` arrive in date order. */
export default function Calendar({ events }: { events: SiteEvent[] }) {
  const [all, setAll] = useState(false);
  const open = events.filter(e => e.status !== "finished"), past = events.filter(e => e.status === "finished").reverse();
  const list = [...open, ...(all ? past : past.slice(0, RECENT))], shown = all ? list : list.slice(0, Math.max(FIRST, open.length));
  const hidden = open.length + past.length - shown.length;
  if (!events.length) return <p className="st-events-empty">Nenhum leilão marcado no momento. As datas novas aparecem aqui assim que a equipe programa um leilão, e o aviso também sai no grupo.</p>;
  return <>
    <ol className="st-events">{shown.map(event => {
      const day = spParts(event.starts_at).date, past = event.status === "finished";
      return <li key={event.id} className={`st-event${past ? " is-past" : ""}`}>
        <div className="st-event-cover">
          {/* eslint-disable-next-line @next/next/no-img-element -- spoiler shown as uploaded */}
          {event.cover ? <img src={event.cover} alt="" loading="lazy"/> : <Layers size={40} aria-hidden="true"/>}
          {event.status === "running" && <span className="st-tag is-live">Acontecendo agora</span>}
          {past && <span className="st-tag">Encerrado</span>}
        </div>
        <div className="st-event-body">
          <div className="st-event-date"><b>{Number(day.slice(8))}</b><small>{MONTHS[Number(day.slice(5, 7)) - 1]}</small></div>
          <div>
            <h3>{event.name}</h3>
            <p>{WEEK_NAMES[new Date(`${day}T12:00:00Z`).getUTCDay()]}, {hour(event.starts_at)}{event.ends_at ? ` às ${hour(event.ends_at)}` : ""}</p>
            <p>{event.cards} {event.cards === 1 ? "carta" : "cartas"}</p>
          </div>
        </div>
      </li>;
    })}</ol>
    {(hidden > 0 || all) && past.length > RECENT && <p className="st-events-more"><button type="button" className="st-btn st-btn-quiet" onClick={() => setAll(!all)}>{all ? "Mostrar menos" : "Ver leilões anteriores"}</button></p>}
  </>;
}
