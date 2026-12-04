import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin-auth";
import BannersPanel from "./banners-panel";

export const dynamic = "force-dynamic";
export const metadata = { title: "Banners do site | Pokéttox" };

export default async function BannersPage() {
  if (!await getAdmin()) redirect("/equipe/entrar");
  return <BannersPanel/>;
}
