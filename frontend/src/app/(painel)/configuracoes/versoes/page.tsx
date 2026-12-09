import { requireUser } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function VersionsPage() {
  await requireUser();
  redirect("/dashboard");
}
