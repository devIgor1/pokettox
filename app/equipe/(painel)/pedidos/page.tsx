import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin-auth";
import Orders from "./orders";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pedidos de envio | Pokéttox" };

export default async function OrdersPage() {
  if (!await getAdmin()) redirect("/equipe/entrar");
  return <Orders/>;
}
