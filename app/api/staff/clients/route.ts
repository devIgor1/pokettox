import { failure, json, requireStaff } from "@/lib/server";
import { clientRows } from "@/lib/reports";

/** Participants with what they won, owe and keep in the vault (biggest buyers first). ?q= filters by name, phone or e-mail. */
export async function GET(req: Request) {
  try {
    await requireStaff();
    const params = new URL(req.url).searchParams;
    return json(await clientRows((params.get("q") || "").trim().slice(0, 80), params.get("sample") === "1"));
  } catch (error) { return failure(error); }
}
