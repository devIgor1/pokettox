import { failure, json, sameOrigin } from "@/lib/server";
import { requireParticipant } from "@/lib/participant-session";
import { cancelVaultShipment } from "@/lib/vault";

/** Gives up a shipment whose freight was not paid yet: the cards go back to the vault. */
export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    sameOrigin(req);
    const participant = await requireParticipant(req);
    await cancelVaultShipment(participant.id, (await context.params).id);
    return json({ ok: true });
  } catch (error) { return failure(error); }
}
