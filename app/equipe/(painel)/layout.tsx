import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin-auth";
import PanelShell from "./panel-shell";

export const dynamic = "force-dynamic";

/**
 * Staff panel shell: side menu plus the page. Layouts are not rendered again on navigation, so each
 * page (and every API route) still checks the session itself.
 */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await getAdmin();
  if (!admin) redirect("/equipe/entrar");
  return <PanelShell email={admin.email}>{children}</PanelShell>;
}
