"use client";
// Frame around every panel page: side menu (a drawer on phones), top bar, warnings and page background.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import { motion } from "motion/react";
import { ArrowUpRight, Bot, ChartColumn, Gavel, House, Images, KeyRound, LogOut, Menu, MessageSquareText, Package, PanelLeft, Users, Vault } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { PanelToaster, ThemeToggle } from "../panel-theme";
import HealthBanner, { type Health } from "./health-banner";
import { useLoad } from "./panel-ui";

type Item = { href: string; label: string; icon: ComponentType<{ className?: string }> };
const GROUPS: { label: string; items: Item[] }[] = [
  { label: "Operação", items: [
    { href: "/equipe", label: "Início", icon: House },
    { href: "/equipe/leiloes", label: "Leilões", icon: Gavel },
    { href: "/equipe/mensagens", label: "Mensagens", icon: MessageSquareText },
    { href: "/equipe/clientes", label: "Clientes", icon: Users },
    { href: "/equipe/pedidos", label: "Pedidos de envio", icon: Package },
    { href: "/equipe/banners", label: "Banners do site", icon: Images },
  ] },
  { label: "Acompanhamento", items: [
    { href: "/equipe/resumo", label: "Visão geral", icon: ChartColumn },
    { href: "/equipe/robo", label: "Robô do WhatsApp", icon: Bot },
  ] },
];
const ACCOUNT: Item = { href: "/equipe/conta", label: "Meu acesso", icon: KeyRound };
const isActive = (pathname: string, href: string) => href === "/equipe" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

// Whether the desktop menu is narrowed to icons, remembered between visits.
const MENU_KEY = "painel-menu", MENU_EVENT = "painel-menu";
const watchMenu = (notify: () => void) => { window.addEventListener(MENU_EVENT, notify); return () => window.removeEventListener(MENU_EVENT, notify); };
const menuNarrow = () => { try { return localStorage.getItem(MENU_KEY) === "estreito"; } catch { return false; } };

/** Bot state as a color: null when the site cannot tell (bot address not configured). */
function botState(health: Health | null) {
  if (!health?.bot) return null;
  return !health.bot.running ? { tone: "bg-red-500", text: "Robô fora do ar" } : !health.bot.connected ? { tone: "bg-amber-500", text: "Robô desconectado" } : { tone: "bg-emerald-500", text: "Robô conectado" };
}
function Dot({ tone, pulse, className }: { tone: string; pulse?: boolean; className?: string }) {
  return <span className={cn("relative flex size-2 shrink-0", className)} aria-hidden="true">
    {pulse && <span className={cn("panel-ping absolute inset-0 rounded-full", tone)}/>}
    <span className={cn("relative size-2 rounded-full", tone)}/>
  </span>;
}

function NavLink({ item: { href, label, icon: Icon }, active, narrow, scope, onNavigate, extra }: { item: Item; active: boolean; narrow: boolean; scope: string; onNavigate: () => void; extra?: ReactNode }) {
  const link = <Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined} aria-label={narrow ? label : undefined}
    className={cn("group relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors", active ? "text-foreground" : "text-muted-foreground hover:text-foreground", narrow && "justify-center px-0")}>
    {/* The highlight slides from the previous page's item to this one. */}
    {active ? <motion.span layoutId={`nav-${scope}`} transition={{ type: "spring", bounce: 0.15, duration: 0.45 }} className="absolute inset-0 rounded-lg bg-accent"/>
      : <span className="absolute inset-0 rounded-lg transition-colors group-hover:bg-accent/60"/>}
    {active && <span className="absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-full bg-primary"/>}
    <Icon className="relative size-[18px] shrink-0"/>
    {!narrow && <span className="relative truncate">{label}</span>}
    {extra}
  </Link>;
  return narrow ? <Tooltip><TooltipTrigger asChild>{link}</TooltipTrigger><TooltipContent side="right" sideOffset={8}>{label}</TooltipContent></Tooltip> : link;
}

function SideMenu({ email, narrow, scope, health, onNavigate }: { email: string; narrow: boolean; scope: string; health: Health | null; onNavigate: () => void }) {
  const pathname = usePathname(), bot = botState(health);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function logout() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (!response.ok) throw new Error();
      window.location.replace("/equipe/entrar");
    } catch { setError("Não foi possível sair. Tente novamente."); setBusy(false); }
  }
  const quiet = cn("group relative flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground", narrow && "justify-center px-0");
  const tip = (label: string, node: ReactNode) => narrow ? <Tooltip><TooltipTrigger asChild>{node}</TooltipTrigger><TooltipContent side="right" sideOffset={8}>{label}</TooltipContent></Tooltip> : node;
  return <TooltipProvider delayDuration={150}>
    <div className={cn("flex h-14 shrink-0 items-center border-b px-4", narrow && "justify-center px-0")}>
      <Link href="/equipe" onClick={onNavigate} aria-label="Pokéttox, ir para o início do painel" className="flex items-center gap-2.5 rounded-lg">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-b from-[#ffdf70] to-[#f2b51d] text-[#3b2c04] shadow-[inset_0_1px_0_rgb(255_255_255/.6),0_1px_2px_rgb(0_0_0/.25)]"><Vault className="size-[18px]"/></span>
        {!narrow && <span className="panel-display text-[1.1875rem] font-bold">Poké<span className="text-primary">ttox</span></span>}
      </Link>
    </div>
    <nav aria-label="Menu do painel" className="flex-1 overflow-y-auto px-3 py-4">
      {GROUPS.map(group => <div key={group.label} className="mb-5 last:mb-0">
        {narrow ? <div className="mx-auto mb-2 h-px w-6 bg-border first:hidden" aria-hidden="true"/> : <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-muted-foreground/80 uppercase">{group.label}</p>}
        <ul className="grid gap-0.5">{group.items.map(item => <li key={item.href}>
          <NavLink item={item} active={isActive(pathname, item.href)} narrow={narrow} scope={scope} onNavigate={onNavigate}
            extra={item.href === "/equipe/robo" && bot ? <Dot tone={bot.tone} pulse={bot.tone === "bg-emerald-500"} className={narrow ? "absolute top-2 right-3" : "relative ml-auto"}/> : undefined}/>
        </li>)}</ul>
      </div>)}
    </nav>
    <div className="grid shrink-0 gap-0.5 border-t px-3 py-3">
      {tip("Site da loja", <Link href="/" onClick={onNavigate} className={quiet} aria-label={narrow ? "Site da loja" : undefined}><ArrowUpRight className="size-[18px] shrink-0"/>{!narrow && <span>Site da loja</span>}</Link>)}
      <NavLink item={ACCOUNT} active={isActive(pathname, ACCOUNT.href)} narrow={narrow} scope={scope} onNavigate={onNavigate}/>
      {tip("Sair", <button type="button" onClick={logout} disabled={busy} className={quiet} aria-label={narrow ? "Sair" : undefined}><LogOut className="size-[18px] shrink-0"/>{!narrow && <span>{busy ? "Saindo…" : "Sair"}</span>}</button>)}
      {error && <p role="alert" className="px-3 text-xs text-destructive">{error}</p>}
      {!narrow && <p className="mt-2 flex items-center gap-2.5 rounded-lg border bg-background/60 px-3 py-2 text-xs text-muted-foreground" title={email}>
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/12 text-[11px] font-semibold text-primary uppercase" aria-hidden="true">{email[0]}</span>
        <span className="truncate">{email}</span>
      </p>}
    </div>
  </TooltipProvider>;
}

export default function PanelShell({ email, children }: { email: string; children: ReactNode }) {
  const pathname = usePathname();
  const narrow = useSyncExternalStore(watchMenu, menuNarrow, () => false), [drawer, setDrawer] = useState(false);
  // One request feeds the warning strip, the menu dot and the chip in the top bar.
  const { data: health } = useLoad<Health>("/api/staff/health", 60_000);
  const bot = botState(health);
  const section = [...GROUPS.flatMap(g => g.items), ACCOUNT].find(item => isActive(pathname, item.href))?.label ?? "Painel";
  function toggleMenu() {
    try { localStorage.setItem(MENU_KEY, narrow ? "largo" : "estreito"); } catch { /* without storage the menu stays wide */ }
    window.dispatchEvent(new Event(MENU_EVENT));
  }
  const barButton = "size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";
  return <div className="flex min-h-svh">
    <motion.aside initial={false} animate={{ width: narrow ? 68 : 256 }} transition={{ type: "spring", bounce: 0, duration: 0.35 }}
      className="sticky top-0 z-40 hidden h-svh shrink-0 flex-col overflow-hidden border-r bg-sidebar md:flex">
      <SideMenu email={email} narrow={narrow} scope="desktop" health={health} onNavigate={() => {}}/>
    </motion.aside>
    <Sheet open={drawer} onOpenChange={setDrawer}>
      <SheetContent side="left" className="flex w-[280px] flex-col gap-0 bg-sidebar p-0 [&>button]:top-4">
        <SheetTitle className="sr-only">Menu do painel</SheetTitle><SheetDescription className="sr-only">Páginas da área da equipe.</SheetDescription>
        <SideMenu email={email} narrow={false} scope="mobile" health={health} onNavigate={() => setDrawer(false)}/>
      </SheetContent>
    </Sheet>

    <div className="flex min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/75 px-3 backdrop-blur-xl sm:px-5">
        <button type="button" onClick={() => setDrawer(true)} aria-label="Abrir o menu" className={cn(barButton, "flex md:hidden")}><Menu className="size-[18px]"/></button>
        <button type="button" onClick={toggleMenu} aria-label={narrow ? "Alargar o menu" : "Estreitar o menu"} aria-pressed={narrow} className={cn(barButton, "hidden md:flex")}><PanelLeft className="size-[18px]"/></button>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden="true"/>
        <p className="flex min-w-0 items-center gap-2 text-sm"><span className="hidden text-muted-foreground sm:inline">Área da equipe</span><span className="hidden text-muted-foreground/50 sm:inline" aria-hidden="true">/</span><span className="truncate font-semibold">{section}</span></p>
        <div className="ml-auto flex items-center gap-1.5">
          {bot && <Link href="/equipe/robo" className="hidden h-8 items-center gap-2 rounded-full border bg-card px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline-flex">
            <Dot tone={bot.tone} pulse={bot.tone === "bg-emerald-500"}/> {bot.text}
          </Link>}
          <ThemeToggle/>
        </div>
      </header>
      <HealthBanner data={health}/>
      {/* Block wrapper: the pages center themselves with margin auto, which in a flex column would also center them vertically. */}
      <div className="relative min-w-0 flex-1">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-80 overflow-hidden" aria-hidden="true">
          <div className="panel-grid panel-fade-side absolute inset-0"/>
          <div className="panel-aura-side absolute inset-0"/>
        </div>
        <div className="relative">{children}</div>
      </div>
    </div>
    <PanelToaster/>
  </div>;
}
