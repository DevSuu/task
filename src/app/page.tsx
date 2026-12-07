import { headers } from "next/headers";
import { redirect } from "next/navigation";

export default async function Home() {
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") || headerList.get("host") || "";
  const isQrDomain = host.startsWith("qr.") || host.includes("qr.i4t.pro.vn");

  if (isQrDomain) {
    redirect("/hub");
  }

  redirect("/dashboard");
}
