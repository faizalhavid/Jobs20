import { db, getSingletonUser } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";

/** Serve the uploaded job source (image/pdf) for preview in the workspace.
 *  Path always from DB row. Inline disposition so <img>/<iframe> can preview it. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSingletonUser();
  const job = await db.job.findFirst({ where: { id, userId: user.id } });
  if (!job?.rawFilePath) return Response.json({ error: "no uploaded file for this job" }, { status: 404 });
  const bytes = await readStoredFile(job.rawFilePath);
  if (!bytes) return Response.json({ error: "file missing" }, { status: 404 });
  const ext = job.rawFilePath.split(".").pop()?.toLowerCase();
  const type = ext === "pdf" ? "application/pdf"
    : ext === "png" ? "image/png"
    : ext === "webp" ? "image/webp"
    : "image/jpeg";
  return new Response(new Uint8Array(bytes), { headers: { "content-type": type, "content-disposition": "inline" } });
}
