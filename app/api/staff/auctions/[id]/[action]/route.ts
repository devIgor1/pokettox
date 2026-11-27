import { z } from "zod";
import { AppError, failure, json, readBody, requireStaff, sameOrigin } from "@/lib/server";
import { AuctionError, auctionDetail, cancelAuction, duplicateAuction, removeAward, scheduleAuction, setAward, settleAuctions, unscheduleAuction } from "@/lib/auction-engine";
import { wakeBot } from "@/lib/bot-shared";
import { auctionCsv } from "@/lib/csv";

type Context = { params: Promise<{ id: string; action: string }> };
const reason = z.string().trim().min(3, "Explique o motivo da alteração.").max(500, "Motivo muito longo.");
const awardSchema = z.object({
  cardId: z.string().uuid(), participantId: z.string().min(1).max(80).optional(),
  amountCents: z.number({ invalid_type_error: "Informe o valor do arremate." }).int().positive("Informe o valor do arremate.").max(100_000_000), reason,
});
const removeSchema = z.object({ cardId: z.string().uuid(), reason });

/** Auction life cycle (schedule, back to draft, cancel, duplicate) and audited corrections of awards. */
export async function POST(req: Request, context: Context) {
  try {
    sameOrigin(req);
    const admin = await requireStaff();
    const { id, action } = await context.params;
    const body = await readBody(req);
    let created: string | undefined;
    try {
      if (action === "schedule") await scheduleAuction(id);
      else if (action === "unschedule") await unscheduleAuction(id);
      else if (action === "cancel") await cancelAuction(id);
      else if (action === "duplicate") created = await duplicateAuction(id, admin.id);
      else if (action === "award") await setAward(admin, id, awardSchema.parse(body));
      else if (action === "remove-award") await removeAward(admin, id, removeSchema.parse(body));
      else throw new AppError("Página não encontrada.", 404);
    } catch (error) {
      if (error instanceof AuctionError) throw new AppError(error.message, error.status);
      throw error;
    }
    if (action === "schedule" || action === "unschedule" || action === "cancel") await wakeBot(); // new times to wait for
    return json({ ok: true, id: created }, created ? 201 : 200);
  } catch (error) { return failure(error); }
}

/** GET …/export: the auction result as a spreadsheet (CSV that opens in Excel and Google Sheets). */
export async function GET(_req: Request, context: Context) {
  try {
    await requireStaff();
    const { id, action } = await context.params;
    if (action !== "export") throw new AppError("Página não encontrada.", 404);
    await settleAuctions();
    const detail = await auctionDetail(id);
    if (!detail) throw new AppError("Leilão não encontrado.", 404);
    return new Response(auctionCsv(detail.cards), { headers: {
      "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="leilao-${id.slice(0, 8)}.csv"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) { return failure(error); }
}
