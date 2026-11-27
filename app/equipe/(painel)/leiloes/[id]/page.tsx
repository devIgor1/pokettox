import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin-auth";
import AuctionDetail from "../auction-detail";

export const dynamic = "force-dynamic";
export const metadata = { title: "Leilão | PokéCofre" };

export default async function AuctionPage({ params }: { params: Promise<{ id: string }> }) {
  if (!await getAdmin()) redirect("/equipe/entrar");
  return <AuctionDetail id={(await params).id}/>;
}
