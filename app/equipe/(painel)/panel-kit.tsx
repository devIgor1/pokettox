"use client";
// Visual building blocks of the staff panel: page frame, surfaces, stats, tabs, empty states.
// The motion and glow ideas come from Aceternity UI (glowing effect, card spotlight, animated tabs,
// number ticker, stacked-cards empty state), rewritten on the panel's own color tokens.
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ComponentType, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { animate, motion } from "motion/react";
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Eye, EyeOff, FlaskConical } from "lucide-react";
import { GlowingEffect } from "@/components/aceternity/glowing-effect";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { Tone } from "./panel-ui";

type Icon = ComponentType<{ className?: string }>;
const EASE = [0.16, 1, 0.3, 1] as const;

/** Fades content in once, when it first appears. `delay` staggers neighbors. */
export function Reveal({ delay = 0, className, children }: { delay?: number; className?: string; children: ReactNode }) {
  return <motion.div className={className} initial={{ opacity: 0, y: 10, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
    transition={{ duration: 0.45, delay, ease: EASE }}>{children}</motion.div>;
}

/** Centered column every panel page lives in. */
export function Page({ className, children }: { className?: string; children: ReactNode }) {
  return <main className={cn("mx-auto grid w-full max-w-[1240px] grid-cols-[minmax(0,1fr)] content-start gap-6 px-4 py-7 sm:px-6 lg:px-8 lg:py-9", className)}>{children}</main>;
}

/** Page title block. `back` adds the link to the parent list; children are the page actions. */
export function PageHeader({ title, description, back, badge, children }: {
  title: ReactNode; description?: ReactNode; back?: { href: string; label: string }; badge?: ReactNode; children?: ReactNode;
}) {
  return <Reveal className="grid gap-4">
    {back && <Link href={back.href} className="group inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
      <ArrowLeft className="size-4 transition-transform group-hover:-translate-x-0.5"/> {back.label}
    </Link>}
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="panel-display text-[1.75rem] leading-tight font-semibold text-balance sm:text-[2rem]">{title}</h1>
          {badge}
        </div>
        {description && <p className="mt-1.5 max-w-2xl text-[0.9375rem] leading-relaxed text-pretty text-foreground/75">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  </Reveal>;
}

/** Bordered card. With a title it gets a header row; `flush` drops the body padding (tables, lists). */
export function Surface({ title, note, actions, flush, className, bodyClassName, children, ...props }: {
  title?: ReactNode; note?: ReactNode; actions?: ReactNode; flush?: boolean; className?: string; bodyClassName?: string; children: ReactNode; "aria-label"?: string; "aria-labelledby"?: string;
}) {
  return <section className={cn("panel-surface min-w-0 overflow-hidden", className)} {...props}>
    {(title || actions) && <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-5 py-3.5">
      <div className="min-w-0"><h2 className="text-[0.9375rem] leading-snug font-semibold">{title}</h2>{note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}</div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>}
    <div className={cn(!flush && "p-5", bodyClassName)}>{children}</div>
  </section>;
}

/** Counts up to the value (and from the old value to the new one when the data refreshes). */
export function Ticker({ value, format = String }: { value: number; format?: (value: number) => string }) {
  const node = useRef<HTMLSpanElement>(null), shown = useRef(0), formatter = useRef(format);
  useEffect(() => { formatter.current = format; });
  useEffect(() => {
    const el = node.current;
    if (!el) return;
    const write = (v: number) => { shown.current = v; el.textContent = formatter.current(Math.round(v)); };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return write(value);
    const run = animate(shown.current, value, { duration: 0.9, ease: EASE, onUpdate: write });
    return () => run.stop();
  }, [value]);
  // Screen readers get the final number at once; the animated copy is decoration.
  return <><span ref={node} aria-hidden="true">{format(0)}</span><span className="sr-only">{format(value)}</span></>;
}

/** One headline number. Pass `count` to animate it, or `value` for text that is not a plain number. */
export function Stat({ label, value, count, format, note, icon: Icon, delay = 0 }: {
  label: string; value?: ReactNode; count?: number; format?: (value: number) => string; note?: ReactNode; icon?: Icon; delay?: number;
}) {
  return <Reveal delay={delay} className="relative rounded-2xl">
    <GlowingEffect spread={36} glow disabled={false} proximity={56} inactiveZone={0.01} borderWidth={2}/>
    <div className="panel-surface relative h-full overflow-hidden p-5">
      <div className="panel-dots panel-fade-corner pointer-events-none absolute inset-0" aria-hidden="true"/>
      <div className="relative flex items-start justify-between gap-3">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</p>
        {Icon && <span className="-mt-1 -mr-1 flex size-8 shrink-0 items-center justify-center rounded-lg border bg-background text-muted-foreground"><Icon className="size-4"/></span>}
      </div>
      <p className="panel-display relative mt-2 text-[1.75rem] leading-none font-semibold tabular-nums">{count !== undefined ? <Ticker value={count} format={format}/> : value}</p>
      {note && <p className="relative mt-2 text-xs text-muted-foreground">{note}</p>}
    </div>
  </Reveal>;
}

/** Tabs whose highlight slides between options (Aceternity animated tabs). */
export function PillTabs<T extends string>({ value, onChange, items, label, className }: {
  value: T; onChange: (value: T) => void; items: readonly { value: T; label: string; count?: number; icon?: Icon }[]; label: string; className?: string;
}) {
  const id = useId();
  function keys(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = items[(items.findIndex(i => i.value === value) + step + items.length) % items.length];
    onChange(next.value);
    event.currentTarget.querySelector<HTMLElement>(`[data-tab="${next.value}"]`)?.focus();
  }
  return <div role="tablist" aria-label={label} onKeyDown={keys} className={cn("flex w-fit max-w-full flex-wrap gap-1 rounded-xl border bg-muted/60 p-1", className)}>
    {items.map(({ value: v, label: text, count, icon: Icon }) => {
      const active = v === value;
      return <button key={v} type="button" role="tab" data-tab={v} aria-selected={active} tabIndex={active ? 0 : -1} onClick={() => onChange(v)}
        className={cn("relative flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors", active ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
        {active && <motion.span layoutId={`${id}-pill`} transition={{ type: "spring", bounce: 0.18, duration: 0.5 }} className="absolute inset-0 rounded-lg border bg-card shadow-sm"/>}
        {Icon && <Icon className="relative size-4"/>}
        <span className="relative">{text}</span>
        {count !== undefined && <span className={cn("relative rounded-full px-1.5 text-[11px] leading-[18px] font-semibold tabular-nums", active ? "bg-primary/12 text-primary" : "bg-foreground/8")}>{count}</span>}
      </button>;
    })}
  </div>;
}

/** Card with a soft light that follows the pointer (Aceternity card spotlight). Renders as the given tag. */
export function SpotlightCard({ as: Tag = "div", className, children, ...props }: {
  as?: "div" | "li" | "article"; className?: string; children: ReactNode; draggable?: boolean;
} & Pick<React.HTMLAttributes<HTMLElement>, "onDragStart" | "onDragEnd" | "onDragOver" | "onDragEnter">) {
  function track(event: React.MouseEvent<HTMLElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--mx", `${event.clientX - box.left}px`);
    event.currentTarget.style.setProperty("--my", `${event.clientY - box.top}px`);
  }
  return <Tag onMouseMove={track} className={cn("group/spot panel-surface relative overflow-hidden", className)} {...props}>
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 opacity-0 transition-opacity duration-300 group-hover/spot:opacity-100"
      style={{ background: "radial-gradient(320px circle at var(--mx, 50%) var(--my, 0%), color-mix(in oklab, var(--primary), transparent 88%), transparent 70%)" } as CSSProperties}/>
    {children}
  </Tag>;
}

const PILL_DOT: Record<Tone, string> = { neutral: "bg-white/60", info: "bg-sky-400", live: "bg-amber-400", good: "bg-emerald-400", bad: "bg-red-400", off: "bg-white/35" };
/** Status pill for the top of a MediaCard cover: dark glass, so it reads over any picture in both themes. */
export function CoverPill({ tone = "neutral", pulse = tone === "live", children }: { tone?: Tone; pulse?: boolean; children: ReactNode }) {
  return <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/15 bg-black/55 px-2.5 text-xs font-semibold text-white backdrop-blur-md">
    <span className="relative flex size-1.5" aria-hidden="true">
      {pulse && <span className={cn("panel-ping absolute inset-0 rounded-full", PILL_DOT[tone])}/>}
      <span className={cn("relative size-1.5 rounded-full", PILL_DOT[tone])}/>
    </span>
    {children}
  </span>;
}
/** Round arrow for the footer of a MediaCard that opens something; it fills in while the card is hovered. */
export function CardArrow() {
  return <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full border bg-background text-muted-foreground transition-colors duration-300 group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground">
    <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-0.5"/>
  </span>;
}

export type CardFigure = { label: string; value: ReactNode; end?: boolean; muted?: boolean };
/**
 * The one card of the panel's picture grids (auctions, the cards of an auction, the cards being edited).
 * Top: the picture, with the title and a line of details over a dark fade, a number and a status pill in
 * the top left and a free slot in the top right. Below: big figures, then whatever the page adds
 * (children), then an optional footer row. `fit: "contain"` is for card photos, which must show whole:
 * the picture floats over a blurred copy of itself; "cover" fills the frame, for banner-like images.
 */
export function MediaCard({ as = "li", image, placeholder, index, pill, corner, title, meta, figures, footer, dense, className, children, ...drag }: {
  as?: "div" | "li" | "article";
  image?: { src: string | null | undefined; alt: string; fit?: "cover" | "contain"; href?: string; hrefLabel?: string; dimmed?: boolean };
  placeholder: ReactNode; index?: ReactNode; pill?: ReactNode; corner?: ReactNode; title: ReactNode; meta?: ReactNode;
  figures?: CardFigure[]; footer?: ReactNode; dense?: boolean; className?: string; children?: ReactNode; draggable?: boolean;
} & Pick<React.HTMLAttributes<HTMLElement>, "onDragStart" | "onDragEnd" | "onDragOver" | "onDragEnter">) {
  const contain = image?.fit === "contain";
  /* eslint-disable @next/next/no-img-element -- stored photos shown as uploaded; no optimization needed in the panel */
  const picture = image?.src ? <>
    {contain && <img src={image.src} alt="" aria-hidden="true" draggable={false} className="absolute inset-0 size-full scale-125 object-cover opacity-45 blur-2xl"/>}
    <img src={image.src} alt={image.alt} loading="lazy" draggable={false}
      className={cn("relative size-full transition-transform duration-700 ease-out", contain ? "object-contain px-3 pt-3 pb-[4.75rem] group-hover:scale-[1.03]" : "object-cover group-hover:scale-[1.06]", image.dimmed && "opacity-70 grayscale")}/>
  </> : <span className="panel-grid flex size-full flex-col items-center justify-center gap-1.5 pb-12 text-xs font-medium text-white/40">{placeholder}</span>;
  /* eslint-enable @next/next/no-img-element */
  return <SpotlightCard as={as} className={cn("panel-lift group flex flex-col", className)} {...drag}>
    <div className={cn("relative overflow-hidden bg-[#0b1020]", contain ? "panel-glare aspect-square" : "aspect-[16/10]")}>
      {image?.src && image.href ? <a href={image.href} target="_blank" rel="noopener noreferrer" aria-label={image.hrefLabel} className="block size-full">{picture}</a> : picture}
      {/* Card photos keep their own brightness: the fade only covers the strip where the title sits. */}
      <span className={cn("pointer-events-none absolute inset-0 bg-gradient-to-t", contain ? "from-black/85 from-8% via-black/25 via-30% to-transparent to-45%" : "from-black/90 via-black/35 via-45% to-black/10")} aria-hidden="true"/>
      {(index !== undefined || pill) && <span className="absolute top-3 left-3 flex items-center gap-1.5">
        {index !== undefined && <span className="flex h-7 min-w-7 items-center justify-center gap-0.5 rounded-full border border-white/15 bg-black/55 px-2 text-xs font-bold text-white tabular-nums backdrop-blur-md">{index}</span>}
        {pill}
      </span>}
      {corner && <span className="absolute top-3 right-3 z-20 flex gap-1.5">{corner}</span>}
      <div className={cn("pointer-events-none absolute inset-x-0 bottom-0 grid gap-1 text-white", dense ? "p-3.5" : "p-4")}>
        <h3 className={cn("panel-display line-clamp-2 leading-snug font-semibold text-balance", dense ? "text-base" : "text-lg")}>{title}</h3>
        {meta && <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-white/75">{meta}</p>}
      </div>
    </div>
    <div className={cn("flex flex-1 flex-col", dense ? "gap-3 p-3.5" : "gap-3.5 p-4")}>
      {figures && <dl className={cn("flex items-start", dense ? "gap-4" : "gap-6")}>
        {figures.map(({ label, value, end, muted }) => <div key={label} className={cn("flex min-w-0 flex-col-reverse", end && "ml-auto text-right")}>
          <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</dt>
          <dd className={cn("panel-display leading-tight font-semibold tabular-nums", dense ? "text-lg" : "text-xl", muted && "text-muted-foreground")}>{value}</dd>
        </div>)}
      </dl>}
      {children}
      {footer && <div className="mt-auto flex min-h-9 items-center justify-between gap-2 border-t pt-3 text-sm">{footer}</div>}
    </div>
  </SpotlightCard>;
}

/**
 * Friendly placeholder for an empty list: a small stack of blank cards behind the icon. On the page it is a
 * card like the list it stands in for; `inset` is the flatter version for use inside another card.
 */
export function EmptyState({ icon: Icon, title, description, children, inset, className }: { icon: Icon; title: string; description?: ReactNode; children?: ReactNode; inset?: boolean; className?: string }) {
  return <Reveal className={cn("relative overflow-hidden px-6 py-14 text-center", inset ? "rounded-xl border bg-muted/50" : "panel-surface", className)}>
    <div className="panel-dots panel-fade-radial pointer-events-none absolute inset-0" aria-hidden="true"/>
    <div className="relative mx-auto mb-6 h-20 w-28" aria-hidden="true">
      <motion.span initial={{ rotate: 0, x: 0 }} animate={{ rotate: -10, x: -22 }} transition={{ duration: 0.6, delay: 0.15, ease: EASE }} className="absolute inset-x-5 inset-y-0 rounded-xl border bg-muted"/>
      <motion.span initial={{ rotate: 0, x: 0 }} animate={{ rotate: 10, x: 22 }} transition={{ duration: 0.6, delay: 0.15, ease: EASE }} className="absolute inset-x-5 inset-y-0 rounded-xl border bg-muted"/>
      <span className="absolute inset-x-5 inset-y-0 flex items-center justify-center rounded-xl border bg-card text-primary shadow-md"><Icon className="size-7"/></span>
    </div>
    <p className="panel-display relative text-lg font-semibold">{title}</p>
    {description && <p className="relative mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-pretty text-muted-foreground">{description}</p>}
    {children && <div className="relative mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
  </Reveal>;
}

const HUES = [218, 262, 190, 152, 28, 340, 45];
/** Round initials tile; the color is derived from the name so the same person always looks the same. */
export function Avatar({ name, className }: { name: string | null | undefined; className?: string }) {
  const text = (name ?? "").trim(), words = text.split(/\s+/).filter(Boolean);
  const initials = words.length ? (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase() : "?";
  const hue = HUES[[...text].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % HUES.length];
  return <span aria-hidden="true" style={{ "--h": hue } as CSSProperties}
    className={cn("flex size-9 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--h)_70%_92%)] text-xs font-semibold text-[hsl(var(--h)_55%_32%)] dark:bg-[hsl(var(--h)_45%_20%)] dark:text-[hsl(var(--h)_80%_82%)]", className)}>{initials}</span>;
}

const NOTICE = {
  info: "border-primary/25 bg-primary/8 text-foreground",
  warn: "border-amber-500/30 bg-amber-500/10 text-amber-950 dark:text-amber-100",
  bad: "border-red-500/30 bg-red-500/10 text-red-950 dark:text-red-100",
  good: "border-emerald-500/30 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100",
  neutral: "border-border bg-muted/60 text-muted-foreground",
} as const;
/** Inline message box. */
export function Notice({ tone = "neutral", icon: Icon, className, children, role }: { tone?: keyof typeof NOTICE; icon?: Icon; className?: string; children: ReactNode; role?: "alert" | "status" }) {
  return <div role={role} className={cn("flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm leading-relaxed", NOTICE[tone], className)}>
    {Icon && <Icon className="mt-0.5 size-4 shrink-0"/>}<div className="min-w-0">{children}</div>
  </div>;
}

/** Says that the numbers on screen are made up, and when they go away by themselves. */
export function SampleNotice({ children, className }: { children: ReactNode; className?: string }) {
  return <Notice tone="warn" icon={FlaskConical} role="status" className={className}><b>Dados de exemplo.</b> {children}</Notice>;
}
/**
 * Header button that swaps the real data for the examples and back, to judge a layout the real data does not fill yet.
 * Pass `hidden` when the examples are already showing because there is nothing real to go back to.
 */
export function SampleSwitch({ on, onChange, hidden }: { on: boolean; onChange: (on: boolean) => void; hidden?: boolean }) {
  if (hidden) return null;
  return <Button variant="outline" onClick={() => onChange(!on)} aria-pressed={on}>{on ? <EyeOff/> : <Eye/>} {on ? "Voltar aos dados reais" : "Ver com dados de exemplo"}</Button>;
}

/** A card in a table or list: the name first; its grade or condition and its number come after, smaller. */
export function CardName({ name, number, state, className }: { name: string; number?: string | null; state?: string | null; className?: string }) {
  const details = [state, number && `nº ${number}`].filter(Boolean).join(" · ");
  return <span className={cn("inline-flex flex-wrap items-baseline gap-x-2", className)}><span className="font-medium">{name}</span>{details && <span className="text-xs text-muted-foreground tabular-nums">{details}</span>}</span>;
}
/** Small label over a value, for the fact grids inside cards. */
export function Fact({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <div className={cn("min-w-0", className)}>
    <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</dt>
    <dd className="mt-0.5 text-sm font-medium break-words">{children}</dd>
  </div>;
}

/** Vertical list with a rail and a dot per entry (Aceternity timeline, compact). */
export function Timeline({ className, children }: { className?: string; children: ReactNode }) {
  return <ol className={cn("relative grid gap-4 before:absolute before:top-1.5 before:bottom-1.5 before:left-[5px] before:w-px before:bg-border", className)}>{children}</ol>;
}
export function TimelineItem({ time, tone = "neutral", children }: { time: ReactNode; tone?: "neutral" | "good" | "bad" | "live"; children: ReactNode }) {
  const dot = { neutral: "bg-muted-foreground/50", good: "bg-emerald-500", bad: "bg-red-500", live: "bg-amber-500" }[tone];
  return <li className="relative grid gap-0.5 pl-6 text-sm">
    <span aria-hidden="true" className={cn("absolute top-1.5 left-0 size-[11px] rounded-full ring-4 ring-card", dot)}/>
    <time className="text-xs text-muted-foreground tabular-nums">{time}</time>
    <span className="leading-relaxed">{children}</span>
  </li>;
}

const PAGE_SIZES = [5, 10, 15, 20];
/** Splits a list already in memory into pages. Returns the rows of the current page and what <Pager> needs. */
export function usePaged<T>(all: T[], initialSize = PAGE_SIZES[0]) {
  const [size, setSize] = useState(initialSize), [wanted, setPage] = useState(0);
  // The list can shrink while the page is open (data refresh): never point past its last page.
  const pages = Math.max(1, Math.ceil(all.length / size)), page = Math.min(wanted, pages - 1);
  return { rows: all.slice(page * size, (page + 1) * size), pager: { total: all.length, size, page, pages, setPage, setSize: (next: number) => { setSize(next); setPage(0); } } };
}
/** Footer of a paged list: how many rows per page, which rows are showing, previous and next. Hidden while everything fits the smallest page. */
export function Pager({ total, size, page, pages, setPage, setSize, label }: ReturnType<typeof usePaged>["pager"] & { label: string }) {
  const id = useId();
  if (total <= PAGE_SIZES[0]) return null;
  return <nav aria-label={`Páginas: ${label}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-5 py-3 text-xs text-muted-foreground">
    <div className="flex items-center gap-2">
      <label htmlFor={id}>Por página</label>
      <Select value={String(size)} onValueChange={value => setSize(Number(value))}>
        <SelectTrigger id={id} size="sm" className="h-8 w-[4.5rem] text-xs tabular-nums"><SelectValue/></SelectTrigger>
        <SelectContent>{PAGE_SIZES.map(n => <SelectItem key={n} value={String(n)} className="tabular-nums">{n}</SelectItem>)}</SelectContent>
      </Select>
    </div>
    <div className="flex items-center gap-2">
      <span className="tabular-nums" aria-live="polite">{page * size + 1}–{Math.min(total, (page + 1) * size)} de {total}</span>
      <Button variant="outline" size="icon-sm" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Página anterior" title="Página anterior"><ChevronLeft/></Button>
      <Button variant="outline" size="icon-sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} aria-label="Próxima página" title="Próxima página"><ChevronRight/></Button>
    </div>
  </nav>;
}
