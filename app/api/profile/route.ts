import { db, getSingletonUser } from "@/lib/db";
import { z } from "zod";

const SkillIn = z.object({ name: z.string().min(1), category: z.string().nullable().optional(), level: z.string().nullable().optional() });
const ExpIn = z.object({ company: z.string().min(1), title: z.string().min(1), startDate: z.string().nullable().optional(), endDate: z.string().nullable().optional(), description: z.string().nullable().optional(), skills: z.string().nullable().optional() });
const PutBody = z.object({
  fullName: z.string().nullable().optional(), headline: z.string().nullable().optional(),
  email: z.string().nullable().optional(), phone: z.string().nullable().optional(),
  location: z.string().nullable().optional(), links: z.string().nullable().optional(), summary: z.string().nullable().optional(),
  skills: z.array(SkillIn).optional(), experience: z.array(ExpIn).optional(),
});

async function loadProfile() {
  const user = await getSingletonUser();
  return db.candidateProfile.findUnique({
    where: { userId: user.id },
    include: { skills: true, experience: true, education: true, projects: true, certifications: true, organizations: true },
  });
}

export async function GET() {
  return Response.json(await loadProfile());
}

/** Full-replace upsert for personal fields + skills/experience (MVP-simple; education etc. via later slices). */
export async function PUT(req: Request) {
  const parsed = PutBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const b = parsed.data;
  const user = await getSingletonUser();
  const profileId = (await db.candidateProfile.findUnique({ where: { userId: user.id }, select: { id: true } }))!.id;
  await db.$transaction(async (tx) => {
    await tx.candidateProfile.update({
      where: { id: profileId },
      data: { fullName: b.fullName, headline: b.headline, email: b.email, phone: b.phone, location: b.location, links: b.links, summary: b.summary },
    });
    if (b.skills) {
      await tx.skill.deleteMany({ where: { profileId } });
      if (b.skills.length) await tx.skill.createMany({ data: b.skills.map((s) => ({ profileId, name: s.name, category: s.category ?? null, level: s.level ?? null })) });
    }
    if (b.experience) {
      await tx.experience.deleteMany({ where: { profileId } });
      if (b.experience.length) await tx.experience.createMany({ data: b.experience.map((e) => ({ profileId, ...e })) });
    }
  });
  return Response.json(await loadProfile());
}
