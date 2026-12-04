import { AppError, db, failure, json, requireStaff, sameOrigin, setting } from "@/lib/server";
import { auctionDetail, settleAuctions } from "@/lib/auction-engine";
import { ownerList } from "../../owners/route";

type Context = { params: Promise<{ id: string }> };

/** One auction with its cards, votes, results, awards by buyer and audit trail. */
export async function GET(_req: Request, context: Context) {
  try {
    await requireStaff();
    const { id } = await context.params;
    await settleAuctions();
    const detail = await auctionDetail(id);
    if (!detail) throw new AppError("Leilão não encontrado.", 404);
    const [groups, owners] = await Promise.all([db().prepare("SELECT jid,subject,size FROM bot_groups ORDER BY subject").all(), ownerList()]);
    return json({ ...detail, groups: groups.results, owners, storage: Boolean(setting("BLOB_READ_WRITE_TOKEN")) });
  } catch (error) { return failure(error); }
}

/** Deletes a draft (with its cards). Anything already scheduled or published is kept as history. */
export async function DELETE(req: Request, context: Context) {
  try {
    sameOrigin(req);
    await requireStaff();
    const { id } = await context.params;
    const result = await db().prepare("DELETE FROM auctions WHERE id=? AND status='draft'").bind(id).run();
    if (!result.meta.changes) throw new AppError("Só rascunhos podem ser excluídos.", 409);
    return json({ ok: true });
  } catch (error) { return failure(error); }
}
