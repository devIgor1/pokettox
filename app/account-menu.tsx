"use client";
// Right side of the site header for a signed-in participant: the vault button and a menu under the person's name.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronDown, LogOut, UserRound, Vault } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export default function AccountMenu({ name }: { name?: string | null }) {
  const router = useRouter(), pathname = usePathname(), [leaving, setLeaving] = useState(false);
  const first = name?.trim().split(/\s+/)[0] || "Minha conta";
  async function logout() {
    setLeaving(true);
    try {
      const response = await fetch("/api/account/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (!response.ok) throw new Error();
      // The account pages need a session; anywhere else the page just shows again as a visitor.
      if (pathname.startsWith("/conta")) router.replace("/"); else router.refresh();
    } catch { setLeaving(false); }
  }
  return <>
    <Link className="st-btn st-btn-primary st-btn-small" href="/conta/cofre" aria-current={pathname === "/conta/cofre" ? "page" : undefined}><Vault size={16}/> Cofre</Link>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="st-btn st-btn-quiet st-btn-small st-user" aria-label={`Conta de ${first}`}>
          <UserRound size={16}/><span className="st-user-name">{first}</span><ChevronDown size={15} className="st-user-caret"/>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="st-menu">
        <DropdownMenuItem asChild><Link href="/conta/perfil"><UserRound size={16}/> Perfil</Link></DropdownMenuItem>
        <DropdownMenuSeparator/>
        <DropdownMenuItem disabled={leaving} onSelect={event => { event.preventDefault(); void logout(); }}><LogOut size={16}/> {leaving ? "Saindo…" : "Sair"}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </>;
}
