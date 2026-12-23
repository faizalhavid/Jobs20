import { redirect } from "next/navigation";

export default function InsightRedirect() {
  redirect("/pipeline?tab=insights");
}
