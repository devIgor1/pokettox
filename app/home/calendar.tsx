"use client";
// Events calendar of the home page: a month grid beside the list of that month's auctions.
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { SiteEvent } from "@/lib/site";
import { spParts } from "@/lib/time";

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const SHORT = MONTHS.map(m => m.slice(0, 3));
const WEEK = ["D", "S", "T", "Q", "Q", "S", "S"], WEEK_NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
/** "2026-12" plus or minus months. */
function shift(month: string, by: number) {
  const date = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + by, 1));
  return date.toISOString().slice(0, 7);
}
const hour = (ms: number) => spParts(ms).time.replace(":", "h").replace(/h00$/, "h");

/** `now` comes from the server so the first render is the same on both sides. */
export default function Calendar({ events, now }: { events: SiteEvent[]; now: number }) {
  const today = spParts(now).date;
  const days = events.map(event => ({ event, day: spParts(event.starts_at).date }));
  const next = days.find(d => d.event.status !== "finished");
  const [month, setMonth] = useState((next?.day ?? today).slice(0, 7)), [picked, setPicked] = useState(next?.day ?? "");
  const inMonth = days.filter(d => d.day.startsWith(month));
  const year = Number(month.slice(0, 4)), index = Number(month.slice(5)) - 1;
  const first = new Date(Date.UTC(year, index, 1)).getUTCDay(), length = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  const months = days.map(d => d.day.slice(0, 7)), min = [today.slice(0, 7), ...months].sort()[0], max = [today.slice(0, 7), ...months].sort().at(-1)!;
  return <div className="st-calendar">
    <div className="st-month">
      <div className="st-month-bar">
        <span className="st-month-name" aria-live="polite">{MONTHS[index]} de {year}</span>
        <div className="st-month-nav">
          <button type="button" onClick={() => setMonth(shift(month, -1))} disabled={month <= min} aria-label="Mês anterior"><ChevronLeft size={18}/></button>
          <button type="button" onClick={() => setMonth(shift(month, 1))} disabled={month >= max} aria-label="Próximo mês"><ChevronRight size={18}/></button>
        </div>
      </div>
      <div className="st-month-grid">
        {WEEK.map((letter, i) => <span key={i} title={WEEK_NAMES[i]}>{letter}</span>)}
        {Array.from({ length: first }, (_, i) => <i key={`gap-${i}`}/>)}
        {Array.from({ length }, (_, i) => {
          const day = `${month}-${String(i + 1).padStart(2, "0")}`, here = inMonth.filter(d => d.day === day);
          const classes = ["st-day", day === today && "is-today", here.length && "has-event", here.length && here.every(d => d.event.status === "finished") && "is-past", here.length && day === picked && "is-picked"].filter(Boolean).join(" ");
          return here.length
            ? <button key={day} type="button" className={classes} onClick={() => setPicked(day)} aria-pressed={day === picked} aria-label={`Dia ${i + 1}: ${here.map(d => d.event.name).join("; ")}`}>{i + 1}</button>
            : <span key={day} className={classes}>{i + 1}</span>;
        })}
      </div>
      <p className="st-month-legend"><span><i/>Leilão marcado</span><span><i className="is-past"/>Já encerrado</span></p>
    </div>
    {inMonth.length === 0
      ? <p className="st-events-empty">Nenhum leilão marcado para {MONTHS[index]}. As datas novas aparecem aqui assim que a equipe programa um leilão, e o aviso também sai no grupo.</p>
      : <ol className="st-events">{inMonth.map(({ event, day }) => {
        const past = event.status === "finished";
        return <li key={event.id} className={`st-event${past ? " is-past" : ""}${day === picked ? " is-picked" : ""}`}>
          <div className="st-event-date"><b>{Number(day.slice(8))}</b><small>{SHORT[index]}</small></div>
          <div>
            <h3>{event.name}</h3>
            <p>{WEEK_NAMES[new Date(`${day}T12:00:00Z`).getUTCDay()]}, {hour(event.starts_at)}{event.ends_at ? ` às ${hour(event.ends_at)}` : ""} · {event.cards} {event.cards === 1 ? "carta" : "cartas"}</p>
          </div>
          <span className={`st-tag${event.status === "running" ? " is-live" : past ? "" : " is-next"}`}>{event.status === "running" ? "Acontecendo agora" : past ? "Encerrado" : "Programado"}</span>
        </li>;
      })}</ol>}
  </div>;
}
