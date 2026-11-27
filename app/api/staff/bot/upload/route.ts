import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { AppError, failure, json, requireStaff, sameOrigin, setting } from "@/lib/server";
import { MEDIA_FOLDERS, MEDIA_MAX_BYTES, MEDIA_TYPES } from "@/lib/bot-shared";

/**
 * Card photos and videos go from the browser straight to Vercel Blob (files are too large to pass
 * through a function). This route only hands a signed, short-lived upload permission to staff.
 */
export async function POST(req: Request) {
  try {
    sameOrigin(req);
    await requireStaff();
    const token = setting("BLOB_READ_WRITE_TOKEN");
    if (!token) throw new AppError("O armazenamento de fotos ainda não foi configurado (Vercel Blob). Veja OPERACAO.md.", 503);
    const body = await req.json() as HandleUploadBody;
    if (body?.type !== "blob.generate-client-token") throw new AppError("Solicitação inválida.", 400);
    const result = await handleUpload({
      // The token is passed explicitly: with BLOB_STORE_ID also set, the SDK would otherwise try
      // Vercel OIDC, which does not exist outside Vercel (local development).
      request: req, body, token,
      onBeforeGenerateToken: async pathname => {
        if (!new RegExp(`^(${MEDIA_FOLDERS.join("|")})/[\\w.-]{1,120}$`).test(pathname)) throw new AppError("Nome de arquivo inválido.", 400);
        return { allowedContentTypes: MEDIA_TYPES, maximumSizeInBytes: MEDIA_MAX_BYTES, addRandomSuffix: true };
      },
    });
    return json(result);
  } catch (error) { return failure(error); }
}
