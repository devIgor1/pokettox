import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin-auth";
import Home from "./home";

export const dynamic = "force-dynamic";
export const metadata = { title: "Início | Pokéttox" };

export default async function StaffHomePage() {
  if (!await getAdmin()) redirect("/equipe/entrar");
  return <Home/>;
}
