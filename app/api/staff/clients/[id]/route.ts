import { z } from "zod";
import { AppError, db, failure, json, readBody, requireStaff, sameOrigin } from "@/lib/server";
import { SAMPLE_CLIENT, clientData } from "@/lib/reports";
import { setCardsPaid } from "@/lib/vault";

type Context = { params: Promise<{ id: string }> };

/** One participant: contact, shipping data, staff notes, every card they won (paid or not, in the vault or shipped) and their shipments. */
export async function GET(_req: Request, context: Context) {
  try {
    await requireStaff();
    return json(await clientData((await context.params).id));
  } catch (error) { return failure(error); }
}

const updateSchema = z.object({
  status: z.enum(["active", "blocked"]).optional(), notes: z.string().trim().max(2000, "Observação muito longa.").optional(),
  // Confirms (paid: true) or undoes the payment of cards the participant won.
  payment: z.object({ awardIds: z.array(z.string().uuid()).min(1).max(500), paid: z.boolean() }).optional(),
});

/** Blocks or unblocks a participant (blocked votes never win a card), saves staff notes and confirms payments. */
export async function POST(req: Request, context: Context) {
  try {
    sameOrigin(req);
    const admin = await requireStaff();
    const { id } = await context.params;
    if (id === SAMPLE_CLIENT) throw new AppError("Este é um cliente de exemplo: nada é salvo nele.", 409);
    const input = updateSchema.parse(await readBody(req, 64 * 1024));
    if (input.payment) {
      const changed = await setCardsPaid(id, input.payment.awardIds, input.payment.paid, admin.email);
      if (!changed) throw new AppError(input.payment.paid ? "Nenhum pagamento pendente foi encontrado. Atualize a página." : "Só dá para desfazer o pagamento de cartas que ainda estão no cofre.", 409);
      return json({ ok: true, changed });
    }
    const result = await db().prepare("UPDATE participants SET status=COALESCE(?,status), notes=COALESCE(?,notes), updated_at=? WHERE id=?")
      .bind(input.status ?? null, input.notes ?? null, Date.now(), id).run();
    if (!result.meta.changes) throw new AppError("Cliente não encontrado.", 404);
    return json({ ok: true });
  } catch (error) { return failure(error); }
}
