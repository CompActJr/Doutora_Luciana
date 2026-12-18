import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";

// Respostas e Conhecimento viraram uma lista só; o endereço antigo continua valendo.
export default async function KnowledgePage() {
  await requireUser();
  redirect("/respostas");
}
