import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AppError, db, failure, json, readBody, requireStaff, sameOrigin, setting } from "@/lib/server";
import { isVideoUrl, storedMediaUrl } from "@/lib/bot-shared";

/** A slide of the home page carousel, as the panel sees it. kind 'intro' is the built-in opening block. */
export type Banner = { id: string; kind: "image" | "intro"; title: string; image_url: string | null; mobile_image_url: string | null; link_url: string | null; position: number; active: number };
const list = async () => (await db().prepare("SELECT id,kind,title,image_url,mobile_image_url,link_url,position,active FROM banners ORDER BY position, created_at").all<Banner>()).results;

export async function GET() {
  try {
    await requireStaff();
    return json({ banners: await list(), storage: Boolean(setting("BLOB_READ_WRITE_TOKEN")) });
  } catch (error) { return failure(error); }
}

const photo = z.string().max(600).refine(storedMediaUrl, "Envie a imagem de novo.").refine(url => !isVideoUrl(url), "Use uma imagem.");
/** Where the banner leads: a page of this site ("/conta/cadastro") or a full https address. */
const link = z.string().trim().max(500).refine(value => {
  if (!value || /^\/(?!\/)/.test(value)) return true;
  try { return new URL(value).protocol === "https:"; } catch { return false; }
}, "Use um endereço começando com https:// ou uma página do site, como /conta/cadastro.");
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), id: z.string().uuid().optional(), title: z.string().trim().min(3, "Descreva a imagem em poucas palavras.").max(160),
    imageUrl: photo, mobileImageUrl: photo.nullable().default(null), linkUrl: link.default("") }),
  z.object({ action: z.literal("order"), ids: z.array(z.string().max(60)).min(1).max(100) }),
  z.object({ action: z.literal("active"), id: z.string().max(60), active: z.boolean() }),
  z.object({ action: z.literal("delete"), id: z.string().uuid() }),
]);
const MAX_BANNERS = 12;

/** Adds or changes a banner, reorders the slides, shows or hides one, or removes a banner. Answers with the list as it is now. */
export async function POST(req: Request) {
  try {
    sameOrigin(req);
    await requireStaff();
    const input = schema.parse(await readBody(req)), now = Date.now();
    if (input.action === "save") {
      const values = [input.title, input.imageUrl, input.mobileImageUrl, input.linkUrl || null];
      if (input.id) {
        const changed = await db().prepare("UPDATE banners SET title=?, image_url=?, mobile_image_url=?, link_url=?, updated_at=? WHERE id=? AND kind='image'").bind(...values, now, input.id).run();
        if (!changed.meta.changes) throw new AppError("Banner não encontrado.", 404);
      } else {
        const count = await db().prepare("SELECT count(*) AS n, COALESCE(max(position),0) AS last FROM banners").first<{ n: number; last: number }>();
        if ((count?.n ?? 0) > MAX_BANNERS) throw new AppError(`O carrossel aceita até ${MAX_BANNERS} banners. Remova um antes de adicionar outro.`, 409);
        await db().prepare("INSERT INTO banners (id,kind,title,image_url,mobile_image_url,link_url,position,active,created_at,updated_at) VALUES (?,'image',?,?,?,?,?,1,?,?)")
          .bind(randomUUID(), ...values, (count?.last ?? 0) + 1, now, now).run();
      }
    } else if (input.action === "order") {
      await db().batch(input.ids.map((id, position) => db().prepare("UPDATE banners SET position=?, updated_at=? WHERE id=?").bind(position, now, id)));
    } else if (input.action === "active") {
      await db().prepare("UPDATE banners SET active=?, updated_at=? WHERE id=?").bind(input.active ? 1 : 0, now, input.id).run();
    } else {
      await db().prepare("DELETE FROM banners WHERE id=? AND kind='image'").bind(input.id).run();
    }
    return json({ banners: await list() });
  } catch (error) { return failure(error); }
}
