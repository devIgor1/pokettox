import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin-auth";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import AppSidebar from "./app-sidebar";
import HealthBanner from "./health-banner";

export const dynamic = "force-dynamic";

/**
 * Staff panel shell: side menu plus the page. Layouts are not rendered again on navigation, so each
 * page (and every API route) still checks the session itself.
 */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await getAdmin();
  if (!admin) redirect("/equipe/entrar");
  return <SidebarProvider>
    <AppSidebar email={admin.email}/>
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="color-ribbon"/>
      <header className="flex h-12 items-center gap-3 border-b border-border bg-white px-4">
        <SidebarTrigger aria-label="Abrir ou fechar o menu"/>
        <span className="text-sm font-semibold text-muted-foreground">Área da equipe</span>
      </header>
      <HealthBanner/>
      {/* Block wrapper: the pages center themselves with margin auto, which in a flex column would also center them vertically. */}
      <div className="min-w-0">{children}</div>
    </div>
    <Toaster theme="light" position="top-center" richColors/>
  </SidebarProvider>;
}
