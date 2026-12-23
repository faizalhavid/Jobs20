import { redirect } from "next/navigation";

export default function ReviewRedirect() {
  redirect("/pipeline?tab=review");
}
