import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin-auth";
import ClientsList from "./clients-list";

export const dynamic = "force-dynamic";
export const metadata = { title: "Clientes | PokéCofre" };

export default async function Page() {
  if (!await getAdmin()) redirect("/equipe/entrar");
  return <ClientsList/>;
}
