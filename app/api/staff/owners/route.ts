import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AppError, db, failure, json, readBody, requireStaff, sameOrigin } from "@/lib/server";

/** Who the auctioned cards belong to. `commission_bps` is the owner's usual commission (basis points), offered when a card is registered. */
export type Owner = { id: string; name: string; commission_bps: number };
export const ownerList = async () => (await db().prepare("SELECT id,name,commission_bps FROM card_owners ORDER BY lower(name)").all<Owner>()).results;

export async function GET() {
  try {
    await requireStaff();
    return json({ owners: await ownerList() });
  } catch (error) { return failure(error); }
}

const schema = z.object({
  name: z.string().trim().min(2, "Informe o nome do dono.").max(80, "Use até 80 caracteres no nome."),
  commissionBps: z.number().int().min(0).max(10_000, "A comissão vai de 0 a 100%.").default(0),
});
/** Registers an owner (from the card form, or from a spreadsheet being imported). A name that already exists answers with that owner. */
export async function POST(req: Request) {
  try {
    sameOrigin(req);
    await requireStaff();
    const input = schema.parse(await readBody(req));
    const created = await db().prepare("INSERT INTO card_owners (id,name,commission_bps,created_at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING RETURNING id,name,commission_bps")
      .bind(randomUUID(), input.name, input.commissionBps, Date.now()).first<Owner>();
    const owner = created ?? await db().prepare("SELECT id,name,commission_bps FROM card_owners WHERE lower(name)=lower(?)").bind(input.name).first<Owner>();
    if (!owner) throw new AppError("Não foi possível cadastrar o dono. Tente novamente.", 409);
    return json({ owner, created: Boolean(created) }, created ? 201 : 200);
  } catch (error) { return failure(error); }
}
