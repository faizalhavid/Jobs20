import { db, getSingletonUser } from "@/lib/db";
import { ALLOWED_CV_EXTS, MAX_CV_BYTES, cvExt, saveCvFile } from "@/lib/cv-storage";

export async function GET() {
  const user = await getSingletonUser();
  const cvs = await db.cvDocument.findMany({ where: { userId: user.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] });
  return Response.json(cvs);
}

/** Multipart upload: field "file" (pdf/doc/docx, ≤10MB), optional "category", "tags". */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "missing file field" }, { status: 400 });
  const ext = cvExt(file.name);
  if (!ALLOWED_CV_EXTS.has(ext)) return Response.json({ error: `unsupported type .${ext} (allowed: pdf, doc, docx)` }, { status: 400 });
  if (file.size > MAX_CV_BYTES) return Response.json({ error: `file too large: ${(file.size / 1048576).toFixed(1)}MB > 10MB` }, { status: 400 });
  if (file.size === 0) return Response.json({ error: "empty file" }, { status: 400 });

  const user = await getSingletonUser();
  const bytes = Buffer.from(await file.arrayBuffer());
  const { filePath } = await saveCvFile(user.id, file.name, bytes);
  const isFirst = (await db.cvDocument.count({ where: { userId: user.id } })) === 0;
  const cv = await db.cvDocument.create({
    data: {
      userId: user.id, fileName: file.name, filePath,
      category: form?.get("category")?.toString() || null,
      tags: form?.get("tags")?.toString() || null,
      isDefault: isFirst, // first CV becomes default; user can change later
    },
  });
  return Response.json(cv, { status: 201 });
}
