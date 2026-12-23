import { extractProfileFromPdf, extractProfileFromDocx } from "@/lib/profile/import-cv";

/** POST multipart {file: pdf|docx} -> extracted profile JSON (NOT persisted; UI prefills editable form). */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "missing file field" }, { status: 400 });
  if (file.size > 10 * 1024 * 1024) return Response.json({ error: "file too large (>10MB)" }, { status: 400 });
  const ext = file.name.split(".").pop()?.toLowerCase();
  const bytes = Buffer.from(await file.arrayBuffer());
  try {
    const profile = ext === "docx"
      ? await extractProfileFromDocx(bytes)
      : ext === "pdf"
        ? await extractProfileFromPdf(new Uint8Array(bytes))
        : null;
    if (!profile) return Response.json({ error: "unsupported type (pdf or docx only)" }, { status: 400 });
    return Response.json(profile);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message.slice(0, 300) : String(e) }, { status: 422 });
  }
}
