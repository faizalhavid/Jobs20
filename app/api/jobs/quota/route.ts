import { getSingletonUser } from "@/lib/db";
import { getDailyUploadQuota } from "@/lib/jobs/limits";

export async function GET() {
  const user = await getSingletonUser();
  const quota = await getDailyUploadQuota(user);
  return Response.json(quota);
}
