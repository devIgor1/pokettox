import { failure, json, requireStaff } from "@/lib/server";
import { CLIENT_SORTS, clientRows, type ClientSort } from "@/lib/reports";

/**
 * Participants with what they won, owe and keep in the vault, and their place in the ranking.
 * ?q= name, phone or e-mail · ?uf= state of the main address · ?pendentes=1 only who owes · ?ordem= rank | total | cards | vote.
 */
export async function GET(req: Request) {
  try {
    await requireStaff();
    const params = new URL(req.url).searchParams;
    const sort = params.get("ordem") as ClientSort;
    return json(await clientRows({
      q: (params.get("q") || "").trim().slice(0, 80), state: (params.get("uf") || "").trim().toUpperCase().slice(0, 2),
      pending: params.get("pendentes") === "1", sort: CLIENT_SORTS.includes(sort) ? sort : "rank",
    }, params.get("sample") === "1"));
  } catch (error) { return failure(error); }
}
