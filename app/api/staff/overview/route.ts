import { failure, json, requireStaff } from "@/lib/server";
import { overviewData } from "@/lib/reports";

/** Everything the finished auctions recorded: totals, months, each auction, cards, buyers and what was received. */
export async function GET(req: Request) {
  try {
    await requireStaff();
    return json(await overviewData(new URL(req.url).searchParams.get("sample") === "1"));
  } catch (error) { return failure(error); }
}
