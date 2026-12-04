import { z } from "zod";
import { failure, json, limit, readBody, sameOrigin } from "@/lib/server";
import { requireParticipant } from "@/lib/participant-session";
import { createVaultShipment } from "@/lib/vault";

const schema = z.object({
  awardIds: z.array(z.string().uuid()).min(1, "Escolha pelo menos uma carta.").max(100, "Escolha até 100 cartas por envio."),
  addressId: z.string().uuid("Escolha o endereço de entrega."), quoteId: z.string().uuid("Calcule e escolha o frete primeiro."),
});

/**
 * Asks for the shipment of cards kept in the vault. The freight must have been quoted (POST /api/quotes)
 * for the address and for the amount paid for those cards; the order then waits for the freight payment.
 */
export async function POST(req: Request) {
  try {
    sameOrigin(req);
    const participant = await requireParticipant(req);
    const input = schema.parse(await readBody(req));
    const key = z.string().uuid("Identificação da solicitação inválida.").parse(req.headers.get("idempotency-key"));
    await limit(req, "account-shipments", 12);
    const quoteOwner = req.headers.get("cookie")?.match(/(?:^|;\s*)pc_quote=([a-f0-9-]{36})(?:;|$)/)?.[1];
    return json({ ...await createVaultShipment(participant, input, key, quoteOwner), key }, 201);
  } catch (error) { return failure(error); }
}
