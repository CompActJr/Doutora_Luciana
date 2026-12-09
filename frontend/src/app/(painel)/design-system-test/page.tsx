import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";

export default async function ComponentTestPage() {
  if (process.env.DRA_BROWSER_TEST !== "true" || process.env.APP_ORIGIN !== "http://localhost:3100") notFound();
  await requireUser();
  const { ComponentGallery } = await import("../../../../tests/fixtures/component-gallery");
  return <ComponentGallery />;
}
