import { failure, json, requireStaff } from "@/lib/server";
import { homeData } from "@/lib/reports";

/** The staff home: groups for the quick message, what is coming, the last auction results and the growth of each group. */
export async function GET(req: Request) {
  try {
    await requireStaff();
    return json(await homeData(new URL(req.url).searchParams.get("sample") === "1"));
  } catch (error) { return failure(error); }
}
