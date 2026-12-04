"use client";
// Shared by the participant pages (Cofre and Perfil): loading the account, saving, and the page frame.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { FlaskConical, LoaderCircle, LogOut } from "lucide-react";
import type { Account } from "@/app/api/account/route";
import type { Participant } from "@/lib/participant-session";
import { SiteFooter, SiteHeader } from "../site-chrome";

export type { Account };
/** 5511999990000 → (11) 99999-0000 */
export function formatPhone(value: string | null) {
  if (!value) return "";
  const v = value.startsWith("55") ? value.slice(2) : value;
  return v.length === 11 ? `(${v.slice(0, 2)}) ${v.slice(2, 7)}-${v.slice(7)}` : v.length === 10 ? `(${v.slice(0, 2)}) ${v.slice(2, 6)}-${v.slice(6)}` : value;
}
/** "2026-12-03" → "03/12/2026" */
export const dayText = (date: string) => date.split("-").reverse().join("/");
export const errorText = (error: unknown) => error instanceof Error ? error.message : "Tente novamente.";

export async function send<T = { error?: string; participant?: Participant }>(url: string, method: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const result = await response.json().catch(() => ({})) as T & { error?: string };
  if (response.status === 401) throw new Error("Sua sessão terminou. Atualize a página e entre novamente.");
  if (!response.ok) throw new Error(result.error || "Não foi possível salvar agora. Tente novamente.");
  return result;
}
export async function fetchAccount(sample = false): Promise<Account | null> {
  const response = await fetch(`/api/account${sample ? "?sample=1" : ""}`, { cache: "no-store" });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error();
  return await response.json() as Account;
}

/** Loads the account when the page opens; sends the visitor to the login when the session is over. */
export function useAccount(sample = false) {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null), [error, setError] = useState("");
  const apply = useCallback((loaded: Account | null) => {
    if (!loaded) { router.replace("/conta/entrar"); return; }
    setAccount(loaded); setError("");
  }, [router]);
  const failed = useCallback(() => setError("Não foi possível carregar sua conta. Atualize a página."), []);
  useEffect(() => {
    let live = true;
    fetchAccount(sample).then(loaded => { if (live) apply(loaded); }, () => { if (live) failed(); });
    return () => { live = false; };
  }, [apply, failed, sample]);
  const reload = useCallback(async () => { try { apply(await fetchAccount(sample)); } catch { failed(); } }, [apply, failed, sample]);
  const setParticipant = useCallback((participant: Participant) => setAccount(a => a ? { ...a, participant } : a), []);
  return { account, error, reload, setParticipant };
}

/** Header with the two pages of the account, the page itself and the footer. */
export function AccountFrame({ current, name, error, loading, children }: { current: "cofre" | "perfil"; name?: string | null; error: string; loading: boolean; children: ReactNode }) {
  const router = useRouter(), [leaving, setLeaving] = useState(false);
  async function logout() {
    setLeaving(true);
    try { await send("/api/account/logout", "POST", {}); router.replace("/"); } catch { setLeaving(false); }
  }
  return <>
    <SiteHeader nav={[{ href: "/conta/cofre", label: "Cofre", current: current === "cofre" }, { href: "/conta/perfil", label: "Perfil", current: current === "perfil" }]}>
      <span className="ac-user">{name && <span className="ac-user-name" title={name}>{name.split(" ")[0]}</span>}
        <button type="button" className="st-btn st-btn-quiet st-btn-small" onClick={logout} disabled={leaving}><LogOut size={16}/>{leaving ? "Saindo…" : "Sair"}</button>
      </span>
    </SiteHeader>
    <main className="ac-shell">
      {error && <p className="error-box" role="alert">{error}</p>}
      {loading && !error && <p className="ac-loading" role="status"><LoaderCircle className="spin" size={18}/> Carregando sua conta…</p>}
      {children}
    </main>
    <SiteFooter/>
  </>;
}

/** Says that what is on the page is made up, and when it goes away. */
export function SampleBox({ children }: { children: ReactNode }) {
  return <p className="st-sample-box" style={{ marginBottom: 22 }}><FlaskConical size={17} aria-hidden="true"/><span>{children}</span></p>;
}
export const Back = ({ href, children }: { href: string; children: ReactNode }) => <Link className="ac-link" href={href}>{children}</Link>;
