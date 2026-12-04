import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin-auth";
import AuthForm from "../auth-form";
export const dynamic = "force-dynamic";
export default async function LoginPage() {
  if (await getAdmin()) redirect("/equipe");
  return <AuthForm mode="login"/>;
}
