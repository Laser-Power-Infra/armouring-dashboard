import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { auth } from "@/auth";
import { parsePhotoPath, PHOTO_MAX_BYTES, PHOTO_TYPES } from "@/lib/factory/photos";

// Phase 2: gives the phone a short-lived token to put one photo straight into the store (photos are larger than a
// server action may take). Signed-in users only; the path must be factory/<plant>/<point>/<file>.
export async function POST(req: Request) {
  const body = (await req.json()) as HandleUploadBody;
  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        const user = (await auth())?.user;
        if (!user?.email) throw new Error("Sign in to add photos.");
        if (!parsePhotoPath(pathname)) throw new Error("Not a factory photo path.");
        return { allowedContentTypes: [...PHOTO_TYPES], maximumSizeInBytes: PHOTO_MAX_BYTES, addRandomSuffix: true, allowOverwrite: false };
      },
    });
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
