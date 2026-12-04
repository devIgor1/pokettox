// Header and footer of the public site and of the participant account. No hooks here, so both server and client pages can use them.
import Link from "next/link";
import type { ReactNode } from "react";
import { Vault } from "lucide-react";

export function Brand({ href = "/" }: { href?: string }) {
  return <Link href={href} className="st-brand" aria-label="Pokéttox, início">
    <span className="st-brand-mark"><Vault size={21} aria-hidden="true"/></span><span>Poké<b>ttox</b></span>
  </Link>;
}

export type NavItem = { href: string; label: string; current?: boolean };
/** The sections of the home page. On the home itself they are anchors; from any other page they lead back to it. */
export const siteNav = (onHome = false): NavItem[] => [["como-funciona", "Como funciona"], ["vantagens", "Vantagens"], ["calendario", "Calendário"], ["duvidas", "Dúvidas"]]
  .map(([id, label]) => ({ href: `${onHome ? "" : "/"}#${id}`, label }));
/** `nav` are the links beside the brand; `children` are the actions on the right. `sections` hides the links on phones (page anchors). */
export function SiteHeader({ nav, sections, children }: { nav: NavItem[]; sections?: boolean; children: ReactNode }) {
  return <>
    <div className="color-ribbon"/>
    <header className="st-header"><div className="st-wrap st-header-inner">
      <Brand/>
      <nav className={`st-nav${sections ? " is-sections" : ""}`} aria-label="Menu principal">
        {nav.map(item => <Link key={item.href} href={item.href} aria-current={item.current ? "page" : undefined}>{item.label}</Link>)}
      </nav>
      <div className="st-header-actions">{children}</div>
    </div></header>
  </>;
}

export function SiteFooter() {
  return <footer className="st-footer"><div className="st-wrap st-footer-inner">
    <span>© {new Date().getFullYear()} Pokéttox</span>
    <p>Pokémon e os nomes das cartas pertencem aos seus titulares. A Pokéttox é uma loja independente, sem vínculo oficial.</p>
    <Link href="/conta/termos">Termos e privacidade</Link>
    <Link href="/equipe">Área da equipe</Link>
  </div></footer>;
}
