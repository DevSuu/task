"use client";

import React from "react";
import Link from "next/link";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  ArrowLeft,
  CalendarPlus,
  FileText,
  LifeBuoy,
  Mail,
  Phone,
  PlayCircle,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  CheckCircle2,
  AlertTriangle,
  MapPin,
  Clock,
  Cpu,
  QrCode,
  Sparkles,
  ExternalLink,
  Activity,
  Layers,
} from "lucide-react";
import { toast } from "react-hot-toast";
import { canManageMachines } from "@/lib/access";
import { level3Recipients, unitPathLabel } from "@/lib/org";
import { consumableWarnings, hasValidTraining } from "@/lib/scheduling";
import { machineStatusSummary, getDynamicStatus } from "@/lib/machine-status";
import { MachineImageShowcase } from "@/components/machine-image-showcase";
import styles from "./machine-profile.module.css";

interface MachineProfileClientProps {
  data: any;
}

export function MachineProfileClient({ data }: MachineProfileClientProps) {
  const { t, language } = useLanguage();

  React.useEffect(() => {
    if (typeof window !== "undefined" && window.location.search.includes("booking_success=true")) {
      toast.success(
        language === "vi" ? "Đặt máy thành công!" : ((t.equipment as any)?.bookingSuccess || "Booking successful!")
      );
      const url = new URL(window.location.href);
      url.searchParams.delete("booking_success");
      window.history.replaceState({}, document.title, url.pathname + url.search);
    }
  }, [t.equipment, language]);

  const currentUser = data.currentUser;
  const trainingOk = currentUser ? hasValidTraining(currentUser.id, data.machine, data.trainingRecords) : false;
  const lowConsumables = consumableWarnings(data.machine.id, data.consumables, 2);
  const statusSummary = machineStatusSummary(data.machine, data.bookings, undefined, (language as "vi" | "en") || "vi");
  const dynamicStatus = getDynamicStatus(data.machine, data.bookings);
  const isStaff = canManageMachines(currentUser) || currentUser?.role === "supporting_staff";

  // Filter out expired bookings
  const now = new Date();
  const upcomingBookings = (data.bookings || [])
    .filter(
      (b: any) =>
        (b.status === "active" || b.status === "scheduled") &&
        new Date(b.endsAt).getTime() > now.getTime()
    )
    .sort((a: any, b: any) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());

  const heroThemeClass =
    statusSummary.tone === "emerald"
      ? styles.heroEmerald
      : statusSummary.tone === "blue"
      ? styles.heroBlue
      : statusSummary.tone === "amber"
      ? styles.heroAmber
      : styles.heroRose;

  const badgeThemeClass =
    statusSummary.tone === "emerald"
      ? styles.badgeEmerald
      : statusSummary.tone === "blue"
      ? styles.badgeBlue
      : statusSummary.tone === "amber"
      ? styles.badgeAmber
      : styles.badgeRose;

  const textThemeClass =
    statusSummary.tone === "emerald"
      ? styles.textEmerald
      : statusSummary.tone === "blue"
      ? styles.textBlue
      : statusSummary.tone === "amber"
      ? styles.textAmber
      : styles.textRose;

  return (
    <div className={styles.pageWrapper}>
      {/* Top Bar Navigation */}
      <div className={styles.topBar}>
        <div className={styles.backGroup}>
          <Link href="/hub" className={styles.backButton}>
            <ArrowLeft style={{ width: "1rem", height: "1rem" }} />
            <span>{language === "vi" ? "Trang chủ QR Hub" : "QR Hub Home"}</span>
          </Link>
          <Link href="/machines" className={styles.backButton}>
            <Layers style={{ width: "1rem", height: "1rem" }} />
            <span>{language === "vi" ? "Danh mục thiết bị" : "All Machines"}</span>
          </Link>
        </div>

        <div className={styles.topActions}>
          <Link href={`/scan/${data.machine.qrToken}`} className={styles.actionButtonSecondary}>
            <QrCode style={{ width: "1rem", height: "1rem", color: "#38bdf8" }} />
            <span>{language === "vi" ? "Mã QR Thiết Bị" : "Machine QR"}</span>
          </Link>
          {isStaff && (
            <Link href="/admin/maintenance" className={styles.actionButtonSecondary}>
              <Wrench style={{ width: "1rem", height: "1rem", color: "#fbbf24" }} />
              <span>{language === "vi" ? "Bảo trì" : "Maintenance"}</span>
            </Link>
          )}
        </div>
      </div>

      {/* Hero Status Banner */}
      <section className={`${styles.heroBanner} ${heroThemeClass}`}>
        <div className={styles.heroContent}>
          <div className={styles.heroMain}>
            <div className={styles.heroStatusHeader}>
              <div className={`${styles.heroBadge} ${badgeThemeClass}`}>
                <span className={styles.pulsingDot} />
                <span>{statusSummary.label}</span>
              </div>
              <span className={styles.heroStatusLabel}>
                {language === "vi" ? "Trạng thái vận hành" : "Operational Status"}
              </span>
            </div>

            <h1 className={styles.heroMachineTitle}>{data.machine.name}</h1>

            <p className={`${styles.heroStatusText} ${textThemeClass}`}>
              {statusSummary.label}
            </p>
            <p className={styles.heroDetail}>{statusSummary.detail}</p>

            <div className={styles.heroMeta}>
              <div className={styles.heroMetaItem}>
                <MapPin style={{ width: "1rem", height: "1rem", color: "#f97316" }} />
                <span>{data.machine.location}</span>
              </div>
              <div className={styles.heroMetaItem}>
                <Cpu style={{ width: "1rem", height: "1rem", color: "#38bdf8" }} />
                <span>{data.machine.type.replace(/_/g, " ")}</span>
              </div>
              <div className={styles.heroMetaItem}>
                <Clock style={{ width: "1rem", height: "1rem", color: "#a855f7" }} />
                <span>
                  {language === "vi"
                    ? `Đệm ${data.machine.bufferMinutes} phút giữa các ca`
                    : `${data.machine.bufferMinutes}m buffer`}
                </span>
              </div>
            </div>
          </div>

          <div className={styles.heroActions}>
            <Link
              href={`/machines/calendar?machine=${data.machine.id}`}
              className={styles.primaryCtaBtn}
            >
              <CalendarPlus style={{ width: "1.15rem", height: "1.15rem" }} />
              <span>{language === "vi" ? "Đặt lịch máy này" : "Book This Machine"}</span>
            </Link>
            <Link
              href={`/scan/${data.machine.qrToken}`}
              className={styles.secondaryCtaBtn}
            >
              <QrCode style={{ width: "1rem", height: "1rem" }} />
              <span>{language === "vi" ? "Quét mã / Check-in" : "Scan QR Check-in"}</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Main Content 2-Column Grid */}
      <div className={styles.contentGrid}>
        {/* Left Column: Specs, Protocols, Experiments, Docs */}
        <div className={styles.column}>
          <section className={styles.glassCard} style={{ padding: "1rem" }}>
            <MachineImageShowcase machine={data.machine} height={330} variant="hero" enableZoom />
          </section>
          {/* Card: Specifications */}
          <section className={styles.glassCard}>
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>
                <Cpu style={{ width: "1.1rem", height: "1.1rem", color: "#38bdf8" }} />
                <span>{language === "vi" ? "Thông số kỹ thuật & Cấu hình" : "Specifications"}</span>
              </h2>
              <span className={styles.cardBadge}>
                {Object.keys(data.machine.specifications || {}).filter((k) => k !== "imageUrl").length + 2} {language === "vi" ? "mục" : "items"}
              </span>
            </div>

            <div className={styles.specGrid}>
              <div className={styles.specBox}>
                <p className={styles.specLabel}>{language === "vi" ? "Đơn vị quản lý" : "Owner Unit"}</p>
                <p className={styles.specValue}>{unitPathLabel(data.machine.ownerLevel3UnitId, data)}</p>
              </div>
              <div className={styles.specBox}>
                <p className={styles.specLabel}>{language === "vi" ? "Loại thiết bị" : "Asset Type"}</p>
                <p className={styles.specValue}>{data.machine.type.replace(/_/g, " ")}</p>
              </div>
              {Object.entries(data.machine.specifications || {})
                .filter(([key]) => key !== "imageUrl")
                .map(([key, value]) => (
                <div key={key} className={styles.specBox}>
                  <p className={styles.specLabel}>{key}</p>
                  <p className={styles.specValue}>{String(value)}</p>
                </div>
              ))}
              <div className={styles.specBox}>
                <p className={styles.specLabel}>{language === "vi" ? "Thời gian hoạt động" : "Runtime Hours"}</p>
                <p className={styles.specValue}>
                  {Number(data.machine.runtimeHours).toFixed(1)} / {Number(data.machine.maintenanceThresholdHours).toFixed(0)} {language === "vi" ? "giờ" : "hrs"}
                </p>
              </div>
            </div>
          </section>

          {/* Card: Protocols & Experiments */}
          <section className={styles.glassCard}>
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>
                <ShieldAlert style={{ width: "1.1rem", height: "1.1rem", color: "#fbbf24" }} />
                <span>{language === "vi" ? "Quy trình an toàn & Thí nghiệm hỗ trợ" : "Safety & Supported Experiments"}</span>
              </h2>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
              <div>
                <p style={{ fontSize: "0.8rem", fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.6rem" }}>
                  {language === "vi" ? "Quy trình an toàn bắt buộc" : "Mandatory Safety Protocols"}
                </p>
                {data.machine.safetyProtocols?.length > 0 ? (
                  <ul className={styles.bulletList}>
                    {data.machine.safetyProtocols.map((protocol: string, idx: number) => (
                      <li key={idx} className={styles.bulletItem}>
                        <ShieldCheck className={styles.bulletIcon} style={{ width: "1rem", height: "1rem", color: "#38bdf8" }} />
                        <span>{protocol}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.emptyNotice}>
                    {language === "vi" ? "Tuân thủ nội quy an toàn chung của phòng thí nghiệm." : "Follow general laboratory safety rules."}
                  </p>
                )}
              </div>

              <div style={{ borderTop: "1px solid rgba(255, 255, 255, 0.06)", paddingTop: "1rem" }}>
                <p style={{ fontSize: "0.8rem", fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.6rem" }}>
                  {language === "vi" ? "Thí nghiệm & Bài thực hành hỗ trợ" : "Supported Experiments"}
                </p>
                {data.machine.supportedExperiments?.length > 0 ? (
                  <ul className={styles.bulletList}>
                    {data.machine.supportedExperiments.map((exp: string, idx: number) => (
                      <li key={idx} className={styles.bulletItem}>
                        <Sparkles className={styles.bulletIcon} style={{ width: "1rem", height: "1rem", color: "#a855f7" }} />
                        <span>{exp}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.emptyNotice}>
                    {language === "vi" ? "Phục vụ các bài thí nghiệm và nghiên cứu chuyên ngành của đơn vị." : "Supports departmental research and lab coursework."}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Card: Documentation & Videos */}
          <section className={styles.glassCard}>
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>
                <FileText style={{ width: "1.1rem", height: "1.1rem", color: "#38bdf8" }} />
                <span>{language === "vi" ? "Tài liệu & Video hướng dẫn" : "Documentation & Guides"}</span>
              </h2>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              {data.machine.quickStartUrl && (
                <a
                  href={data.machine.quickStartUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.contactCard}
                  style={{ textDecoration: "none" }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                    <PlayCircle style={{ width: "1.5rem", height: "1.5rem", color: "#ef4444", flexShrink: 0 }} />
                    <div>
                      <p className={styles.contactName}>
                        {language === "vi" ? "Video hướng dẫn vận hành nhanh" : "Quick-start Video Guide"}
                      </p>
                      <p className={styles.contactRole}>
                        {language === "vi" ? "Xem video thực hành trực tuyến" : "Watch video online"}
                      </p>
                    </div>
                  </div>
                  <ExternalLink style={{ width: "1rem", height: "1rem", color: "#94a3b8" }} />
                </a>
              )}

              {data.documents && data.documents.length > 0 ? (
                data.documents.map((doc: any) => (
                  <a
                    key={doc.id}
                    href={doc.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.contactCard}
                    style={{ textDecoration: "none" }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                      <FileText style={{ width: "1.3rem", height: "1.3rem", color: "#38bdf8", flexShrink: 0 }} />
                      <div>
                        <p className={styles.contactName}>{doc.title || "Tài liệu kỹ thuật"}</p>
                        <p className={styles.contactRole}>{doc.kind || "Hướng dẫn sử dụng"}</p>
                      </div>
                    </div>
                    <ExternalLink style={{ width: "1rem", height: "1rem", color: "#94a3b8" }} />
                  </a>
                ))
              ) : (
                !data.machine.quickStartUrl && (
                  <p className={styles.emptyNotice}>
                    {language === "vi" ? "Chưa có tài liệu đính kèm cho thiết bị này." : "No documents available."}
                  </p>
                )
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Readiness, Contacts, Upcoming Bookings, SOS */}
        <div className={styles.column}>
          {/* Card: Readiness & Training */}
          <section className={styles.glassCard}>
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>
                <ShieldCheck style={{ width: "1.1rem", height: "1.1rem", color: "#34d399" }} />
                <span>{language === "vi" ? "Điều kiện vận hành (Readiness)" : "Operational Readiness"}</span>
              </h2>
            </div>

            <div
              className={`${styles.readinessBox} ${trainingOk ? styles.readinessOk : styles.readinessWarn}`}
            >
              {trainingOk ? (
                <CheckCircle2 style={{ width: "1.25rem", height: "1.25rem", flexShrink: 0 }} />
              ) : (
                <AlertTriangle style={{ width: "1.25rem", height: "1.25rem", flexShrink: 0 }} />
              )}
              <div style={{ fontSize: "0.85rem", lineHeight: 1.4 }}>
                <strong>
                  {trainingOk
                    ? language === "vi"
                      ? "Đã xác minh đào tạo vận hành"
                      : "Training Verified"
                    : language === "vi"
                    ? "Chưa hoàn thành đào tạo an toàn"
                    : "Training Missing or Expired"}
                </strong>
                <p style={{ margin: "0.2rem 0 0 0", opacity: 0.85, fontSize: "0.8rem" }}>
                  {trainingOk
                    ? language === "vi"
                      ? "Bạn có đầy đủ điều kiện để tự vận hành thiết bị này."
                      : "You have verified clearance for this machine."
                    : language === "vi"
                    ? "Bạn vẫn có thể đặt lịch trước kèm cảnh báo cho người phụ trách."
                    : "You may still book with warning sent to technician."}
                </p>
              </div>
            </div>

            {lowConsumables.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", marginTop: "0.5rem" }}>
                {lowConsumables.map((warning: any) => (
                  <div
                    key={warning.consumable.id}
                    className={styles.readinessBox}
                    style={{ background: "rgba(239, 68, 68, 0.08)", borderColor: "rgba(239, 68, 68, 0.25)", color: "#f87171" }}
                  >
                    <AlertTriangle style={{ width: "1rem", height: "1rem", flexShrink: 0 }} />
                    <span style={{ fontSize: "0.8rem" }}>{warning.message}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Card: Personnel Contacts */}
          <section className={styles.glassCard}>
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>
                <Phone style={{ width: "1.1rem", height: "1.1rem", color: "#f97316" }} />
                <span>{language === "vi" ? "Cán bộ phụ trách & Liên hệ" : "Responsible Personnel"}</span>
              </h2>
            </div>

            <div className={styles.contactGrid}>
              {data.leadTechnician && (
                <div className={styles.contactCard}>
                  <div className={styles.contactInfo}>
                    <p className={styles.contactName}>{data.leadTechnician.fullName || data.leadTechnician.email}</p>
                    <p className={styles.contactRole}>{language === "vi" ? "Kỹ thuật viên trưởng" : "Lead Technician"}</p>
                  </div>
                  <div className={styles.contactActions}>
                    {data.leadTechnician.phone && (
                      <a href={`tel:${data.leadTechnician.phone}`} className={styles.contactBtn} title="Gọi điện">
                        <Phone style={{ width: "0.8rem", height: "0.8rem" }} />
                        <span>{data.leadTechnician.phone}</span>
                      </a>
                    )}
                    {data.leadTechnician.email && (
                      <a href={`mailto:${data.leadTechnician.email}`} className={styles.contactBtn} title="Gửi thư">
                        <Mail style={{ width: "0.8rem", height: "0.8rem" }} />
                        <span>Email</span>
                      </a>
                    )}
                  </div>
                </div>
              )}

              {data.safetyOfficer && (
                <div className={styles.contactCard}>
                  <div className={styles.contactInfo}>
                    <p className={styles.contactName}>{data.safetyOfficer.fullName || data.safetyOfficer.email}</p>
                    <p className={styles.contactRole}>{language === "vi" ? "Cán bộ an toàn phòng Lab" : "Safety Officer"}</p>
                  </div>
                  <div className={styles.contactActions}>
                    {data.safetyOfficer.phone && (
                      <a href={`tel:${data.safetyOfficer.phone}`} className={styles.contactBtn} title="Gọi điện">
                        <Phone style={{ width: "0.8rem", height: "0.8rem" }} />
                        <span>{data.safetyOfficer.phone}</span>
                      </a>
                    )}
                    {data.safetyOfficer.email && (
                      <a href={`mailto:${data.safetyOfficer.email}`} className={styles.contactBtn} title="Gửi thư">
                        <Mail style={{ width: "0.8rem", height: "0.8rem" }} />
                        <span>Email</span>
                      </a>
                    )}
                  </div>
                </div>
              )}

              {level3Recipients(data.machine, data).map((profile: any) => (
                <div key={profile.id} className={styles.contactCard}>
                  <div className={styles.contactInfo}>
                    <p className={styles.contactName}>{profile.fullName}</p>
                    <p className={styles.contactRole}>{language === "vi" ? "Đại diện Bộ môn / Đơn vị" : "Unit Representative"}</p>
                  </div>
                  <div className={styles.contactActions}>
                    {profile.email && (
                      <a href={`mailto:${profile.email}`} className={styles.contactBtn} title="Gửi thư">
                        <Mail style={{ width: "0.8rem", height: "0.8rem" }} />
                        <span>Email</span>
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Card: Upcoming Bookings */}
          <section className={styles.glassCard}>
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>
                <CalendarPlus style={{ width: "1.1rem", height: "1.1rem", color: "#38bdf8" }} />
                <span>{language === "vi" ? "Lịch đặt sắp tới của máy" : "Upcoming Schedule"}</span>
              </h2>
              <Link
                href={`/machines/calendar?machine=${data.machine.id}`}
                style={{ fontSize: "0.75rem", fontWeight: 700, color: "#f97316", textDecoration: "none" }}
              >
                {language === "vi" ? "Xem lịch đầy đủ" : "View Full Calendar"}
              </Link>
            </div>

            <div className={styles.bookingsList}>
              {upcomingBookings.length === 0 ? (
                <p className={styles.emptyNotice}>
                  {language === "vi"
                    ? "Hiện tại không có lịch đặt tiếp theo (Máy đang trống giờ)."
                    : "No upcoming bookings found. Machine is free."}
                </p>
              ) : (
                upcomingBookings.map((b: any) => {
                  const user = data.profiles?.find((p: any) => p.id === b.userId);
                  const userName = user?.fullName || "Người dùng UTT";
                  const isCurrentActive = b.status === "active";

                  return (
                    <div key={b.id} className={styles.bookingRow}>
                      <div>
                        <p className={styles.bookingNotes}>{b.experimentNotes || "Ca máy thí nghiệm"}</p>
                        <p className={styles.bookingSub}>
                          {language === "vi" ? "Đặt bởi: " : "By: "}
                          <span style={{ color: "#f1f5f9" }}>{userName}</span>
                        </p>
                      </div>
                      <div className={styles.bookingTimeGroup}>
                        <span
                          className={styles.heroBadge}
                          style={{
                            fontSize: "0.65rem",
                            padding: "0.15rem 0.5rem",
                            background: isCurrentActive ? "rgba(16, 185, 129, 0.2)" : "rgba(56, 189, 248, 0.2)",
                            color: isCurrentActive ? "#34d399" : "#38bdf8",
                            borderColor: isCurrentActive ? "rgba(16, 185, 129, 0.4)" : "rgba(56, 189, 248, 0.4)",
                          }}
                        >
                          {isCurrentActive
                            ? language === "vi"
                              ? "Đang sử dụng"
                              : "Active Now"
                            : language === "vi"
                            ? "Đã đặt trước"
                            : "Scheduled"}
                        </span>
                        <span className={styles.bookingTime}>
                          {formatBookingRange(b.startsAt, b.endsAt)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Card: SOS Quick Report Form */}
          <section className={styles.glassCard} style={{ borderColor: "rgba(244, 63, 94, 0.2)" }}>
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle} style={{ color: "#f87171" }}>
                <LifeBuoy style={{ width: "1.1rem", height: "1.1rem", color: "#f43f5e" }} />
                <span>{language === "vi" ? "Báo cáo sự cố khẩn cấp (SOS)" : "Emergency Incident (SOS)"}</span>
              </h2>
            </div>

            {currentUser ? (
              <form action="/api/incidents" method="post" className={styles.sosBox}>
                <input type="hidden" name="machineId" value={data.machine.id} />
                <textarea
                  name="message"
                  className={styles.sosTextarea}
                  placeholder={
                    language === "vi"
                      ? "Mô tả sự cố máy (Ví dụ: Máy không lên nguồn, lỗi phần mềm, trục trặc cơ khí...)"
                      : "Describe incident..."
                  }
                  defaultValue="Thiết bị gặp sự cố bất thường trong quá trình vận hành. Đề nghị kỹ thuật viên hỗ trợ khẩn cấp."
                />
                <button type="submit" className={styles.sosButton}>
                  <AlertTriangle style={{ width: "1rem", height: "1rem" }} />
                  <span>{language === "vi" ? "Gửi cảnh báo SOS tới Kỹ thuật viên" : "Alert Technician"}</span>
                </button>
              </form>
            ) : (
              <p className={styles.emptyNotice}>
                {language === "vi"
                  ? "Vui lòng đăng nhập để gửi báo cáo sự cố khẩn cấp."
                  : "Please login to submit incident alert."}
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function formatBookingRange(startsAt: string, endsAt: string) {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const pad = (n: number) => String(n).padStart(2, "0");

  const startDateStr = `${pad(start.getDate())}/${pad(start.getMonth() + 1)}/${start.getFullYear()}`;
  const startTimeStr = `${pad(start.getHours())}:${pad(start.getMinutes())}`;
  const endDateStr = `${pad(end.getDate())}/${pad(end.getMonth() + 1)}/${end.getFullYear()}`;
  const endTimeStr = `${pad(end.getHours())}:${pad(end.getMinutes())}`;

  if (startDateStr === endDateStr) {
    return `${startTimeStr} - ${endTimeStr}, ${startDateStr}`;
  }
  return `${startTimeStr} (${startDateStr}) - ${endTimeStr} (${endDateStr})`;
}
