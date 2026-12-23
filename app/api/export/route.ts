import { db, getSingletonUser } from "@/lib/db";

/** Backup/export: full Job20 workspace JSON download. Secrets excluded (Gmail tokens, env). */
export async function GET() {
  const user = await getSingletonUser();
  const [profile, jobs, cvs, warmupTests, settings, gmailAcct] = await Promise.all([
    db.candidateProfile.findUnique({
      where: { userId: user.id },
      include: { education: true, experience: true, skills: true, projects: true, certifications: true, organizations: true },
    }),
    db.job.findMany({
      where: { userId: user.id },
      include: { fit: true, drafts: true, applications: { include: { messages: true, followUps: true, notes: true } } },
    }),
    db.cvDocument.findMany({ where: { userId: user.id } }),
    db.warmupTest.findMany({ include: { attempts: true } }),
    db.appSettings.findUnique({ where: { userId: user.id } }),
    db.gmailAccount.findUnique({ where: { userId: user.id }, select: { id: true } }),
  ]);

  const applications = jobs.flatMap((j) => j.applications);
  const followUps = applications.flatMap((a) => a.followUps);
  const notes = applications.flatMap((a) => a.notes);
  const warmupAttempts = warmupTests.flatMap((t) => t.attempts);

  const payload = {
    exportedAt: new Date().toISOString(),
    version: 1,
    app: "Job20",
    profile,
    cvs,
    jobs,
    applications,
    followUps,
    notes,
    warmup: { tests: warmupTests, attempts: warmupAttempts },
    settings,
    gmailConnected: Boolean(gmailAcct),
  };
  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="job20-export-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
