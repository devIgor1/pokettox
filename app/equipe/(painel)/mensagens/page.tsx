import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin-auth";
import MessagesPanel from "./messages-panel";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mensagens | PokéCofre" };

export default async function MessagesPage() {
  if (!await getAdmin()) redirect("/equipe/entrar");
  return <MessagesPanel/>;
}
