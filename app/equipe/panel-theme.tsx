"use client";
// Light or dark for the staff area. The choice lives in data-panel on <html> (what app/equipe/panel.css
// and Tailwind's dark: variant read) and in localStorage; with no saved choice it follows the system.
import { useLayoutEffect, useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";

export type Theme = "light" | "dark";
const KEY = "painel-tema", EVENT = "painel-tema";
const PICK = `(function(){var t;try{t=localStorage.getItem("${KEY}")}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";return t})()`;

function pick(): Theme {
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { /* storage blocked: follow the system */ }
  return saved === "light" || saved === "dark" ? saved : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
const subscribe = (notify: () => void) => { window.addEventListener(EVENT, notify); return () => window.removeEventListener(EVENT, notify); };
const current = (): Theme => document.documentElement.dataset.panel === "dark" ? "dark" : "light";

/** The theme in use. During server rendering it reads "light"; the real value arrives before the first paint. */
export function useTheme(): [Theme, (theme: Theme) => void] {
  const theme = useSyncExternalStore(subscribe, current, () => "light" as Theme);
  return [theme, next => {
    try { localStorage.setItem(KEY, next); } catch { /* keeps working for this visit */ }
    document.documentElement.dataset.panel = next;
    window.dispatchEvent(new Event(EVENT));
  }];
}

/**
 * Marks <html> while a staff page is open and unmarks it when leaving, so the public site keeps its own look.
 * The inline script covers full page loads (runs before the first paint, so there is no flash); the effect
 * covers navigation inside the app, where scripts added by React do not run.
 */
export function PanelTheme() {
  useLayoutEffect(() => {
    document.documentElement.dataset.panel = pick();
    window.dispatchEvent(new Event(EVENT));
    return () => { delete document.documentElement.dataset.panel; };
  }, []);
  return <script type={typeof window === "undefined" ? "text/javascript" : "text/plain"} suppressHydrationWarning
    dangerouslySetInnerHTML={{ __html: `document.documentElement.dataset.panel=${PICK}` }}/>;
}

export function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = useTheme(), dark = theme === "dark";
  return <button type="button" onClick={() => setTheme(dark ? "light" : "dark")} aria-label={dark ? "Usar tema claro" : "Usar tema escuro"} title={dark ? "Tema claro" : "Tema escuro"}
    className={cn("flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground", className)}>
    {dark ? <Sun className="size-[18px]"/> : <Moon className="size-[18px]"/>}
  </button>;
}

export function PanelToaster() {
  const [theme] = useTheme();
  return <Toaster theme={theme} position="top-center" richColors/>;
}
