// Dates in the panel are always São Paulo wall time, whatever the browser or server time zone is.
export const TIME_ZONE = "America/Sao_Paulo";
/** Bids close at this time on the publication day unless staff picks another. */
export const DEFAULT_END_TIME = "23:30";

const partsFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** Instant → São Paulo date ("2026-11-26") and time ("20:00"), the formats of date and time inputs. */
export function spParts(ms: number) {
  const p = Object.fromEntries(partsFormat.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
/** São Paulo date and time → instant (ms). null when the text is not a real date and time. */
export function spToMs(date: string, time: string) {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date), t = /^(\d{2}):(\d{2})$/.exec(time);
  if (!d || !t) return null;
  const wall = Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1], +t[2]);
  const asUtc = (ms: number) => { const p = spParts(ms); return Date.parse(`${p.date}T${p.time}:00Z`); };
  // The zone offset at that moment is the gap between the instant and its own wall clock.
  const result = wall + (wall - asUtc(wall));
  const back = spParts(result);
  return back.date === date && back.time === time ? result : null;
}
const dateTime = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const dateTimeSeconds = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
/** "26/11/2026, 20:00" (São Paulo). */
export const formatDateTime = (ms: number) => dateTime.format(new Date(ms));
/** "26/11, 20:00:05" (São Paulo), for vote history. */
export const formatMoment = (ms: number) => dateTimeSeconds.format(new Date(ms));
