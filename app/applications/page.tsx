import { redirect } from "next/navigation";

export default function ApplicationsRedirect() {
  redirect("/pipeline?tab=applications");
}
