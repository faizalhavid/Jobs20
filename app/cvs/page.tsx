import { redirect } from "next/navigation";

export default function CvsRedirect() {
  redirect("/profile?tab=cvs");
}
