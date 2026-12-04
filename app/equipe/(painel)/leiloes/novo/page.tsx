import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin-auth";
import AuctionEditor from "../auction-editor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Novo leilão | Pokéttox" };

export default async function NewAuctionPage() {
  if (!await getAdmin()) redirect("/equipe/entrar");
  return <AuctionEditor/>;
}
