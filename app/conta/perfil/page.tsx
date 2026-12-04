import { redirect } from "next/navigation";
import { getParticipant } from "@/lib/participant-auth";
import Profile from "./profile";
export const dynamic = "force-dynamic";
export const metadata = { title: "Perfil | Pokéttox" };
export default async function ProfilePage() {
  if (!await getParticipant()) redirect("/conta/entrar");
  return <Profile/>;
}
