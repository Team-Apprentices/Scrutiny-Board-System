import { notFound } from "next/navigation";
import SectionManager from "../../../components/section-manager";
import { moduleConfig } from "../../../lib/module-config";

const specialSections = ["users", "paper-submissions", "moderation", "decisions"];

export default async function SectionPage({ params }) {
  const { section } = await params;
  if (!specialSections.includes(section) && !moduleConfig[section]) notFound();
  return <SectionManager section={section} />;
}
