import { db, getSingletonUser } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";

/** Download/preview a stored CV (localhost-only app; path always from DB row, never user input). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSingletonUser();
  const cv = await db.cvDocument.findFirst({ where: { id, userId: user.id } });
  if (!cv) return Response.json({ error: "not found" }, { status: 404 });
  const bytes = await readStoredFile(cv.filePath);
  if (!bytes) return Response.json({ error: "file missing" }, { status: 404 });
  const lower = cv.filePath.toLowerCase();
  const type = lower.endsWith(".pdf") ? "application/pdf"
    : lower.endsWith(".png") ? "image/png"
    : lower.endsWith(".jpg") || lower.endsWith(".jpeg") ? "image/jpeg"
    : lower.endsWith(".webp") ? "image/webp"
    : "application/octet-stream";
  const url = new URL(req.url);
  const inline = url.searchParams.get("inline") === "1";
  const disposition = inline ? "inline" : `attachment; filename="${cv.fileName.replace(/"/g, "")}"`;
  return new Response(new Uint8Array(bytes), {
    headers: { "content-type": type, "content-disposition": disposition },
  });
}
