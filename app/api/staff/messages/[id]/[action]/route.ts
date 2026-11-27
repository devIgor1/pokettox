import { AppError, db, failure, json, requireStaff, sameOrigin } from "@/lib/server";
import { wakeBot } from "@/lib/bot-shared";
import { MessageError, retryMessage, unqueueMessage } from "@/lib/messages";

type Context = { params: Promise<{ id: string; action: string }> };

/** Cancel a scheduled message, try a failed one again, or delete a draft or a template. */
export async function POST(req: Request, context: Context) {
  try {
    sameOrigin(req);
    await requireStaff();
    const { id, action } = await context.params;
    try {
      if (action === "cancel") await unqueueMessage(id, "cancelled");
      else if (action === "retry") { await retryMessage(id); await wakeBot(); }
      else if (action === "delete") {
        const result = await db().prepare("DELETE FROM messages WHERE id=? AND status IN ('draft','template')").bind(id).run();
        if (!result.meta.changes) throw new AppError("Só rascunhos e modelos podem ser excluídos.", 409);
      } else throw new AppError("Página não encontrada.", 404);
    } catch (error) {
      if (error instanceof MessageError) throw new AppError(error.message, error.status);
      throw error;
    }
    return json({ ok: true });
  } catch (error) { return failure(error); }
}
