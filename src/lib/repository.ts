import { getCurrentUser } from "./auth/session";
import { generatePostBookingBuffer } from "./scheduling";
import { readAppData } from "./store";
import type { BookingBuffer } from "./types";

export async function getDashboardData() {
  const data = await readAppData();
  const currentUser = await getCurrentUser();
  const buffers = data.bookings
    .filter((booking) => booking.status !== "canceled")
    .map((booking) => {
      const machine = data.machines.find((candidate) => candidate.id === booking.machineId);
      return machine ? generatePostBookingBuffer(booking, machine) : undefined;
    })
    .filter((buffer): buffer is BookingBuffer => Boolean(buffer));

  return { ...data, buffers, currentUser };
}

export async function getMachineBySlug(slug: string) {
  const data = await getDashboardData();
  const machine = data.machines.find((candidate) => candidate.slug === slug);

  if (!machine) {
    return null;
  }

  return {
    ...data,
    machine,
    leadTechnician: data.profiles.find((profile) => profile.id === machine.leadTechnicianId),
    safetyOfficer: data.profiles.find((profile) => profile.id === machine.safetyOfficerId),
    documents: data.documents.filter((document) => document.machineId === machine.id),
    bookings: data.bookings.filter((booking) => booking.machineId === machine.id),
    notes: data.notes.filter((note) => note.machineId === machine.id && !note.isHidden),
    consumables: data.consumables.filter((consumable) => consumable.machineId === machine.id),
  };
}

export async function getMachineByQrToken(qrToken: string) {
  const data = await getDashboardData();
  return data.machines.find((candidate) => candidate.qrToken === qrToken) ?? null;
}

export async function getBookingDetail(id: string) {
  const data = await getDashboardData();
  const booking = data.bookings.find((candidate) => candidate.id === id);

  if (!booking) {
    return null;
  }

  const machine = data.machines.find((candidate) => candidate.id === booking.machineId);
  const user = data.profiles.find((profile) => profile.id === booking.userId);

  return { ...data, booking, machine, user };
}
