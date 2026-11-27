import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin-auth";
import AuctionsList from "./auctions-list";

export const dynamic = "force-dynamic";
export const metadata = { title: "Leilões | PokéCofre" };

export default async function AuctionsPage() {
  if (!await getAdmin()) redirect("/equipe/entrar");
  return <AuctionsList/>;
}
