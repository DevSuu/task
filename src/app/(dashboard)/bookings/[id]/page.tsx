export const dynamic = "force-dynamic";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { getBookingDetail } from "@/lib/repository";
import { nearestAlternativeMachines, proposeExtension } from "@/lib/scheduling";
import { BookingDetailClient } from "@/components/booking-detail-client";

export default async function BookingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getBookingDetail(id);

  if (!data || !data.machine || !data.booking) {
    notFound();
  }

  const extension = proposeExtension(data.booking, data.machine, 30, data.bookings, data.buffers);
  const alternatives = nearestAlternativeMachines(
    { startsAt: data.booking.endsAt, endsAt: extension.proposedEndsAt },
    data.machine,
    data.machines,
    data.bookings,
    data.buffers,
  );

  return (
    <AppShell>
      <BookingDetailClient data={data} extension={extension} alternatives={alternatives} />
    </AppShell>
  );
}
