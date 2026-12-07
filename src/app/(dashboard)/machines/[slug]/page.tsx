export const dynamic = "force-dynamic";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { getMachineBySlug } from "@/lib/repository";
import { MachineProfileClient } from "@/components/machine-profile-client";

export default async function MachineProfilePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await getMachineBySlug(slug);

  if (!data) {
    notFound();
  }

  return <MachineProfileClient data={data} />;
}
