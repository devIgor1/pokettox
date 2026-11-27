import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin-auth";
import AuctionEditor from "../../auction-editor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Editar leilão | PokéCofre" };

export default async function EditAuctionPage({ params }: { params: Promise<{ id: string }> }) {
  if (!await getAdmin()) redirect("/equipe/entrar");
  return <AuctionEditor id={(await params).id}/>;
}
