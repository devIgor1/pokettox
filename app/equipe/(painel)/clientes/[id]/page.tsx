import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin-auth";
import ClientDetail from "../client-detail";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cliente | PokéCofre" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!await getAdmin()) redirect("/equipe/entrar");
  return <ClientDetail id={(await params).id}/>;
}
