import { redirect } from "next/navigation";
import { getParticipant } from "@/lib/participant-auth";
export const dynamic = "force-dynamic";
/** The account opens on the vault. */
export default async function MemberPage() {
  redirect(await getParticipant() ? "/conta/cofre" : "/conta/entrar");
}
