import Link from "next/link";
import { AlertTriangle, Layers, QrCode } from "lucide-react";

export default async function RetiredQrPage({ searchParams }: { searchParams: Promise<{ machine?: string }> }) {
  const params = await searchParams;
  const machine = params.machine ?? "Thiết bị này";

  return (
    <main style={{ width: "100%", minHeight: "100vh", backgroundColor: "#0b0f19", color: "#e2e8f0", display: "flex", alignItems: "center", justifyContent: "center", padding: "2rem 1rem" }}>
      <section className="eq-panel" style={{ maxWidth: "620px", width: "100%", padding: "2rem", borderColor: "rgba(245, 158, 11, 0.35)", backgroundColor: "#141827" }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem", fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "#fbbf24" }}>
          <AlertTriangle style={{ width: "1rem", height: "1rem" }} />
          <span>Nhãn QR đã thu hồi</span>
        </div>
        <h1 style={{ margin: "0.75rem 0 0 0", fontSize: "1.6rem", fontWeight: 800, color: "#f8fafc", lineHeight: 1.3 }}>
          {machine} không còn sử dụng mã QR này.
        </h1>
        <p style={{ margin: "0.85rem 0 0 0", color: "#94a3b8", fontSize: "0.9rem", lineHeight: 1.6 }}>
          Tem nhãn QR trên thiết bị đã được thu hồi, thay thế hoặc cấp lại mã mới. Vui lòng mở Danh mục Thiết bị hoặc Cổng QR Hub để tra cứu thiết bị hiện hành.
        </p>
        <div style={{ marginTop: "1.5rem", display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
          <Link
            href="/hub"
            className="eq-btn-primary"
            style={{ width: "auto", display: "inline-flex", alignItems: "center", gap: "0.5rem", padding: "0 1.15rem", textDecoration: "none" }}
          >
            <QrCode style={{ width: "1rem", height: "1rem" }} />
            <span>Mở Cổng QR Hub</span>
          </Link>
          <Link
            href="/machines"
            className="eq-btn-banner-action secondary"
            style={{ width: "auto", display: "inline-flex", alignItems: "center", gap: "0.5rem", minHeight: "2.5rem", padding: "0 1.15rem", textDecoration: "none" }}
          >
            <Layers style={{ width: "1rem", height: "1rem" }} />
            <span>Xem Danh mục Thiết bị</span>
          </Link>
        </div>
      </section>
    </main>
  );
}
