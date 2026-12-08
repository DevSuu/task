export const dynamic = "force-dynamic";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, CalendarPlus, CheckCircle2, ClipboardCheck, LifeBuoy, LogIn, LogOut, MapPin, ShieldCheck, Lock, Smartphone } from "lucide-react";
import { InstallAndNotifyActions } from "@/components/scan-actions";
import { SosInteractiveForm } from "@/components/sos-interactive-form";
import { MachineImageShowcase } from "@/components/machine-image-showcase";
import { getDashboardData, getMachineByQrToken } from "@/lib/repository";
import { consumableWarnings, hasValidTraining } from "@/lib/scheduling";
import { machineStatusSummary } from "@/lib/machine-status";

export default async function ScanLandingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await getDashboardData();
  const machine = await getMachineByQrToken(token);

  if (!machine) {
    notFound();
  }

  if (machine.qrRetiredAt) {
    return (
      <div style={{ width: '100%', minHeight: '100vh', backgroundColor: '#0b0f19', color: '#cbd5e1' }}>
        <div style={{ maxWidth: '600px', margin: '0 auto', padding: '2rem 1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <section className="eq-panel" style={{ padding: '1.5rem', borderColor: 'rgba(245, 158, 11, 0.3)', backgroundColor: 'rgba(245, 158, 11, 0.06)', color: '#fbbf24' }}>
            <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 600 }}>Thẻ QR đã ngưng hoạt động</h1>
            <p style={{ margin: '0.75rem 0 0 0', fontSize: '0.875rem', lineHeight: '1.5', color: '#fde047' }}>Nhãn QR của thiết bị này đã bị thu hồi hoặc thay thế. Vui lòng liên hệ ban quản lý phòng lab hoặc mở thư mục danh sách máy.</p>
            <Link href="/machines" className="eq-btn-primary" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', marginTop: '1.25rem', minHeight: '2.5rem', fontSize: '0.875rem', cursor: 'pointer' }}>
              Xem danh mục thiết bị
            </Link>
          </section>
        </div>
      </div>
    );
  }

  const machineBookings = data.bookings.filter((booking) => booking.machineId === machine.id);
  const status = machineStatusSummary(machine, machineBookings);
  const currentUser = data.currentUser;
  const activeOwnBooking = currentUser
    ? machineBookings.find((booking) => booking.userId === currentUser.id && (booking.status === "active" || booking.status === "scheduled"))
    : undefined;
  const trainingOk = currentUser ? hasValidTraining(currentUser.id, machine, data.trainingRecords) : false;
  const lowConsumables = consumableWarnings(machine.id, data.consumables, 2);

  return (
    <div style={{ width: '100%', minHeight: '100dvh', backgroundColor: '#0b0f19', color: '#cbd5e1' }}>
      <div style={{ maxWidth: '600px', margin: '0 auto', padding: 'calc(1.25rem + var(--safe-top, 0px)) 1rem calc(1.5rem + var(--safe-bottom, 0px))', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.25rem 0 0.5rem 0' }}>
        <Link href="/hub" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', textDecoration: 'none' }}>
          <img src="/utt-logo-transparent.png" alt="UTT Logo" style={{ height: '38px', width: 'auto', objectFit: 'contain' }} />
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#ffffff', letterSpacing: '-0.02em' }}>UTT EquipHub</div>
            <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Trạm Quét & Điều Hành Thiết Bị</div>
          </div>
        </Link>
      </div>

      <section className="eq-panel" style={{
        padding: '1.25rem',
        borderColor: status.tone === 'rose' ? 'rgba(244, 63, 94, 0.3)' : status.tone === 'amber' ? 'rgba(245, 158, 11, 0.3)' : status.tone === 'blue' ? 'rgba(59, 130, 246, 0.3)' : 'rgba(16, 185, 129, 0.3)',
        backgroundColor: status.tone === 'rose' ? 'rgba(244, 63, 94, 0.03)' : status.tone === 'amber' ? 'rgba(245, 158, 11, 0.03)' : status.tone === 'blue' ? 'rgba(59, 130, 246, 0.03)' : 'rgba(16, 185, 129, 0.03)',
        color: status.tone === 'rose' ? '#f87171' : status.tone === 'amber' ? '#fbbf24' : status.tone === 'blue' ? '#60a5fa' : '#34d399'
      }}>
        <p style={{ margin: 0, fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Kết quả quét mã QR</p>
        <h1 style={{ margin: '0.5rem 0 0 0', fontSize: '1.75rem', fontWeight: 600 }}>{status.label}</h1>
        <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.875rem' }}>{status.detail}</p>
      </section>

      <section className="eq-panel" style={{ padding: '1.25rem' }}>
        <div style={{ marginBottom: '1rem' }}>
          <MachineImageShowcase machine={machine} height={240} variant="hero" enableZoom />
        </div>
        <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 600, color: '#f8fafc' }}>{machine.name}</h2>
        <p style={{ margin: '0.5rem 0 0 0', display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.875rem', color: '#94a3b8' }}>
          <MapPin style={{ width: '1rem', height: '1rem', color: '#f97316' }} />
          Vị trí: {machine.location}
        </p>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '1.5rem' }}>
          <Link href={`/machines/calendar?machine=${machine.id}`} className="eq-btn-primary" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', textDecoration: 'none', minHeight: '2.75rem', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer' }}>
            <CalendarPlus style={{ width: '1.1rem', height: '1.1rem' }} />
            Đặt lịch mượn máy
          </Link>
          
          {activeOwnBooking && (
            <Link href={`/bookings/${activeOwnBooking.id}`} className="eq-btn-primary" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', textDecoration: 'none', minHeight: '2.75rem', fontSize: '0.875rem', fontWeight: 600, backgroundColor: 'rgba(255, 255, 255, 0.05)', borderColor: 'rgba(255, 255, 255, 0.1)', color: '#e2e8f0', cursor: 'pointer' }}>
              {activeOwnBooking.status === "active" ? <LogOut style={{ width: '1.1rem', height: '1.1rem' }} /> : <LogIn style={{ width: '1.1rem', height: '1.1rem' }} />}
              Bắt đầu / Kết thúc phiên sử dụng
            </Link>
          )}
          
          <Link href={`/machines/${machine.slug}`} className="eq-btn-primary" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', textDecoration: 'none', minHeight: '2.75rem', fontSize: '0.875rem', fontWeight: 600, backgroundColor: 'rgba(255, 255, 255, 0.05)', borderColor: 'rgba(255, 255, 255, 0.1)', color: '#e2e8f0', cursor: 'pointer' }}>
            <ClipboardCheck style={{ width: '1.1rem', height: '1.1rem' }} />
            Hồ sơ & Tài liệu hướng dẫn
          </Link>
        </div>
      </section>

      <section className="eq-panel" style={{ padding: '1.25rem' }}>
        <h2 style={{ margin: 0, fontSize: '0.875rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#f8fafc', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <ShieldCheck style={{ width: '1.1rem', height: '1.1rem', color: '#38bdf8' }} />
          <span>Điều kiện vận hành (Readiness)</span>
        </h2>
        <p style={{ margin: '0.75rem 0 0 0', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem', color: trainingOk ? '#34d399' : '#fbbf24', fontWeight: 600 }}>
          {trainingOk ? <CheckCircle2 style={{ width: '1rem', height: '1rem' }} /> : <AlertTriangle style={{ width: '1rem', height: '1rem' }} />}
          {trainingOk ? "Đã xác minh đào tạo vận hành (Training Verified)." : "Chưa đào tạo hoặc chứng chỉ hết hạn. Vẫn được đặt lịch kèm cảnh báo."}
        </p>
        {lowConsumables.map((warning) => (
          <p key={warning.consumable.id} style={{ margin: '0.5rem 0 0 0', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem', color: '#f87171' }}>
            <AlertTriangle style={{ width: '1rem', height: '1rem' }} />
            {warning.message}
          </p>
        ))}
        
        <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '1rem', listStyle: 'none', padding: 0 }}>
          {machine.safetyProtocols.slice(0, 3).map((item) => (
            <li key={item} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', fontSize: '0.75rem', color: '#cbd5e1' }}>
              <CheckCircle2 style={{ width: '0.875rem', height: '0.875rem', color: '#64748b', marginTop: '0.125rem', flexShrink: 0 }} />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      {currentUser ? (
        <SosInteractiveForm machineId={machine.id} />
      ) : (
        <section className="eq-panel" style={{ padding: '1.25rem', borderColor: 'rgba(245, 158, 11, 0.2)', backgroundColor: 'rgba(245, 158, 11, 0.02)', color: '#fbbf24', fontSize: '0.875rem', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}>
          <Lock style={{ width: '1rem', height: '1rem', color: '#fbbf24' }} />
          <span>Vui lòng đăng nhập qua hệ thống trường để báo cáo SOS hoặc quản lý phiên làm việc.</span>
        </section>
      )}

      <section className="eq-panel" style={{ padding: '1.25rem' }}>
        <h2 style={{ margin: '0 0 0.5rem 0', fontSize: '0.875rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#f8fafc', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <Smartphone style={{ width: '1.1rem', height: '1.1rem', color: '#38bdf8' }} />
          <span>Sử dụng trên điện thoại</span>
        </h2>
        <p style={{ margin: '0.5rem 0 0.75rem 0', fontSize: '0.75rem', lineHeight: '1.4', color: '#94a3b8' }}>
          Thêm ứng dụng web này vào Màn hình chính của điện thoại để nhận thông báo thời gian thực về hàng chờ, lịch bảo trì và thay đổi đặt máy.
        </p>
        <div style={{ marginTop: '0.75rem' }}>
          {currentUser ? (
            <InstallAndNotifyActions userId={currentUser.id} />
          ) : (
            <p style={{ margin: 0, padding: '0.75rem', borderRadius: '0.375rem', backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)', fontSize: '0.75rem', color: '#94a3b8', textAlign: 'center' }}>
              Đăng nhập để nhận thông báo thay đổi trên điện thoại này.
            </p>
          )}
        </div>
      </section>
      </div>
    </div>
  );
}
