import { db, getSingletonUser } from "@/lib/db";
import { listRecentInbox, resolveEncryptedRefreshToken } from "@/lib/gmail";

/** Reply detection (#3): scan inbox, match replies to sent applications, suggest status=replied.
 * Never auto-sends or auto-replies; only updates tracking status + adds an explanatory note. */
export async function POST() {
  const user = await getSingletonUser();
  const token = await resolveEncryptedRefreshToken(user.id);
  if (!token) return Response.json({ error: "Gmail not connected — connect in Settings first" }, { status: 428 });
  let inbox;
  try { inbox = await listRecentInbox(token); }
  catch (e) { return Response.json({ error: `Inbox scan failed (scope may lack gmail.readonly — reconnect Gmail if needed): ${e instanceof Error ? e.message.slice(0, 160) : String(e)}` }, { status: 502 }); }

  const sentApps = await db.application.findMany({
    where: { channel: "gmail_send", status: { in: ["sent", "draft_created"] }, job: { userId: user.id } },
    include: { job: { select: { id: true, title: true, recruiterEmail: true } }, draft: { select: { recipient: true, subject: true } } },
  });
  const normSubject = (s: string) => s.replace(/^(re|fwd?)[:\s]*/i, "").trim().toLowerCase();
  const matched: { applicationId: string; jobTitle: string | null; from: string; subject: string }[] = [];
  for (const app of sentApps) {
    const recipient = (app.draft?.recipient ?? app.job.recruiterEmail ?? "").toLowerCase();
    const sentSubject = normSubject(app.draft?.subject ?? "");
    const hit = inbox.find((m) => {
      const fromAddr = m.from.toLowerCase();
      const fromHit = recipient && fromAddr.includes(recipient);
      const subjHit = sentSubject && normSubject(m.subject) === sentSubject;
      return fromHit || subjHit;
    });
    if (!hit) continue;
    if (matched.some((x) => x.applicationId === app.id)) continue;
    await db.application.update({ where: { id: app.id }, data: { status: "replied" } });
    await db.note.create({ data: { applicationId: app.id, body: `Possible reply detected in Gmail — From: ${hit.from} · Subject: ${hit.subject}${hit.snippet ? ` · “${hit.snippet.slice(0, 140)}”` : ""}` } });
    matched.push({ applicationId: app.id, jobTitle: app.job.title, from: hit.from, subject: hit.subject });
  }
  return Response.json({ scanned: inbox.length, checked: sentApps.length, matched });
}
