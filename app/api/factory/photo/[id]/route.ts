import { auth } from "@/auth";
import { dbFor } from "@/lib/db";
import { photoStream } from "@/lib/factory/photos";
import { PLANTS, type PlantId } from "@/lib/plants";

/** One factory photo, for signed-in users: /api/factory/photo/<id>?plant=kgp. */
export async function GET(req: Request, { params }: RouteContext<"/api/factory/photo/[id]">) {
  if (!(await auth())?.user?.email) return new Response("Sign in to see photos.", { status: 401 });
  const plant = new URL(req.url).searchParams.get("plant") ?? "";
  const id = Number((await params).id);
  if (!(plant in PLANTS) || !Number.isInteger(id)) return new Response("Not found", { status: 404 });
  const photo = await dbFor(plant as PlantId).factoryPhoto.findUnique({ where: { id }, select: { blobPath: true } });
  const r = photo ? await photoStream(photo.blobPath) : null;
  if (!r) return new Response("Not found", { status: 404 });
  return new Response(r.stream, { headers: { "Content-Type": r.blob.contentType, "Cache-Control": "private, max-age=3600" } });
}
