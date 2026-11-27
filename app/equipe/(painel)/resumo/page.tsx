import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin-auth";
import Overview from "./overview";

export const dynamic = "force-dynamic";
export const metadata = { title: "Visão geral | PokéCofre" };

export default async function Page() {
  if (!await getAdmin()) redirect("/equipe/entrar");
  return <Overview/>;
}
