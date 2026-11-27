"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Bot, ChartColumn, Gavel, KeyRound, LogOut, MessageSquareText, Package, Users, Vault } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarSeparator, useSidebar,
} from "@/components/ui/sidebar";

const MODULES = [
  { href: "/equipe", label: "Pedidos", icon: Package },
  { href: "/equipe/leiloes", label: "Leilões", icon: Gavel },
  { href: "/equipe/mensagens", label: "Mensagens", icon: MessageSquareText },
  { href: "/equipe/clientes", label: "Clientes", icon: Users },
  { href: "/equipe/resumo", label: "Visão geral", icon: ChartColumn },
  { href: "/equipe/robo", label: "Robô do WhatsApp", icon: Bot },
];

export default function AppSidebar({ email }: { email: string }) {
  const pathname = usePathname(), { setOpenMobile } = useSidebar();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const active = (href: string) => href === "/equipe" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  const close = () => setOpenMobile(false); // on a phone the menu covers the page
  async function logout() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (!response.ok) throw new Error();
      window.location.replace("/equipe/entrar");
    } catch { setError("Não foi possível sair. Tente novamente."); setBusy(false); }
  }
  return <Sidebar>
    <SidebarHeader>
      <Link href="/equipe" className="panel-brand" onClick={close}><Vault size={22}/><span>Poké<b>Cofre</b></span></Link>
    </SidebarHeader>
    <SidebarContent>
      <SidebarGroup>
        <SidebarGroupLabel>Painel</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>
            {MODULES.map(({ href, label, icon: Icon }) => <SidebarMenuItem key={href}>
              <SidebarMenuButton asChild isActive={active(href)}>
                <Link href={href} onClick={close} aria-current={active(href) ? "page" : undefined}><Icon/><span>{label}</span></Link>
              </SidebarMenuButton>
            </SidebarMenuItem>)}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>
    <SidebarFooter>
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton asChild><Link href="/" onClick={close}><ArrowLeft/><span>Formulário do site</span></Link></SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
      <SidebarSeparator/>
      <p className="truncate px-2 text-xs text-muted-foreground" title={email}>{email}</p>
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton asChild isActive={active("/equipe/conta")}><Link href="/equipe/conta" onClick={close}><KeyRound/><span>Meu acesso</span></Link></SidebarMenuButton>
        </SidebarMenuItem>
        <SidebarMenuItem>
          <SidebarMenuButton onClick={logout} disabled={busy}><LogOut/><span>{busy ? "Saindo…" : "Sair"}</span></SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
      {error && <p role="alert" className="px-2 text-xs text-destructive">{error}</p>}
    </SidebarFooter>
  </Sidebar>;
}
