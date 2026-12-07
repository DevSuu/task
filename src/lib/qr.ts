import QRCode from "qrcode";
import type { Machine } from "./types";

export function machineQrUrl(machine: Machine, configuredBaseUrl?: string) {
  const baseUrl = configuredBaseUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return `${baseUrl.replace(/\/$/, "")}/qr/${machine.qrToken}`;
}

export async function machineQrDataUrl(machine: Machine, configuredBaseUrl?: string) {
  return QRCode.toDataURL(machineQrUrl(machine, configuredBaseUrl), {
    errorCorrectionLevel: "M",
    margin: 1,
    width: 240,
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });
}
