import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "UTT EquipHub | QR-First Equipment Portal",
  description: "Trang giao diện điều hành thiết bị và nguồn lực phòng thí nghiệm UTT",
};

export default function QrHubLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ minHeight: "100vh", width: "100%", background: "#0b1120" }}>
      {children}
    </div>
  );
}
