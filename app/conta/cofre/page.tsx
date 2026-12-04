import { redirect } from "next/navigation";
import { getParticipant } from "@/lib/participant-auth";
import Vault from "./vault";
export const dynamic = "force-dynamic";
export const metadata = { title: "Cofre | Pokéttox" };
/** ?exemplo=1 fills the page with example cards (only for an account that has none of its own). */
export default async function VaultPage({ searchParams }: { searchParams: Promise<{ exemplo?: string }> }) {
  if (!await getParticipant()) redirect("/conta/entrar");
  return <Vault sample={(await searchParams).exemplo === "1"}/>;
}
