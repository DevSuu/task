"use client";

import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "react-hot-toast";
import { signOut } from "next-auth/react";
import { LogOut, MapPin, Calendar, Clock, QrCode, Settings, ChevronDown } from "lucide-react";
import styles from "@/app/(qrhub)/hub.module.css";
import modalStyles from "@/components/modal.module.css";
import { StatusBadge } from "@/components/status-badge";
import { MachineImageShowcase } from "@/components/machine-image-showcase";
import NotificationBell from "@/components/NotificationBell";
import { getDynamicStatus } from "@/lib/machine-status";
import { findConflicts, generatePostBookingBuffer, hasValidTraining } from "@/lib/scheduling";
import type { Machine, Booking, Profile, OrgUnit, TrainingRecord } from "@/lib/types";

interface QrPortalClientProps {
  initialMachines: Machine[];
  initialBookings: Booking[];
  currentUser: any;
  profiles: Profile[];
  orgUnits: OrgUnit[];
  trainingRecords: TrainingRecord[];
}

export function QrPortalClient({
  initialMachines,
  initialBookings,
  currentUser,
  profiles,
  orgUnits,
  trainingRecords,
}: QrPortalClientProps) {
  const router = useRouter();
  const [machines, setMachines] = useState<Machine[]>(initialMachines);
  const [bookings, setBookings] = useState<Booking[]>(initialBookings);

  useEffect(() => {
    setMachines(initialMachines);
  }, [initialMachines]);

  useEffect(() => {
    setBookings(initialBookings);
  }, [initialBookings]);

  // View Navigation
  const [activeTab, setActiveTab] = useState<"fleet" | "my_bookings" | "tasks" | "calendar" | "pvc" | "wiki">("fleet");
  const [isI4tHost, setIsI4tHost] = useState(false);
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [isWaitlistSubmitting, setIsWaitlistSubmitting] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const h = window.location.hostname;
      if (h.endsWith(".i4t.pro.vn") || h === "i4t.pro.vn") {
        setIsI4tHost(true);
      }
    }
  }, []);

  const taskDashboardUrl = isI4tHost ? "https://task.i4t.pro.vn/dashboard" : "/dashboard";
  const isEquipStaff = useMemo(() => {
    const r = String(currentUser?.role || "").toLowerCase();
    return r === "admin" || r === "lead_technician" || r === "safety_officer" || r === "supporting_staff";
  }, [currentUser]);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [unitFilter, setUnitFilter] = useState("all");

  // Modals
  const [bookingMachine, setBookingMachine] = useState<Machine | null>(null);
  const [viewingMachine, setViewingMachine] = useState<Machine | null>(null);
  const [bookingStartsAt, setBookingStartsAt] = useState("");
  const [bookingEndsAt, setBookingEndsAt] = useState("");
  const [experimentNotes, setExperimentNotes] = useState("");
  const [isBookingSubmitting, setIsBookingSubmitting] = useState(false);

  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrInputToken, setQrInputToken] = useState("");

  const [sosModalOpen, setSosModalOpen] = useState(false);
  const [sosMachineId, setSosMachineId] = useState(machines[0]?.id || "");
  const [sosMessage, setSosMessage] = useState("");
  const [isSosSubmitting, setIsSosSubmitting] = useState(false);

  // Sub-modules Lazy Data
  const [tasks, setTasks] = useState<any[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const [meetings, setMeetings] = useState<any[]>([]);
  const [meetingsLoading, setMeetingsLoading] = useState(false);
  const [meetingsLoaded, setMeetingsLoaded] = useState(false);
  const [pvcActivities, setPvcActivities] = useState<any[]>([]);
  const [pvcLoading, setPvcLoading] = useState(false);
  const [pvcLoaded, setPvcLoaded] = useState(false);
  const [wikiDocs, setWikiDocs] = useState<any[]>([]);
  const [wikiLoading, setWikiLoading] = useState(false);
  const [wikiLoaded, setWikiLoaded] = useState(false);

  // Set default booking times whenever a machine is selected
  useEffect(() => {
    if (bookingMachine) {
      const now = new Date();
      // Round up to next 15-minute slot of the current day
      const start = new Date(Math.ceil(now.getTime() / (15 * 60 * 1000)) * (15 * 60 * 1000));
      const end = new Date(start.getTime() + 2 * 3600000);
      const startIso = new Date(start.getTime() - start.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      const endIso = new Date(end.getTime() - end.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

      setBookingStartsAt(startIso);
      setBookingEndsAt(endIso);
      setExperimentNotes("");
    }
  }, [bookingMachine]);

  // Current minimum date-time for booking (strictly cannot book in the past)
  const currentMinDateTime = useMemo(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }, [bookingMachine]);

  // Load sub-module data when corresponding tab is clicked
  useEffect(() => {
    if (activeTab === "tasks" && !tasksLoaded && !tasksLoading) {
      setTasksLoading(true);
      fetch("/api/tasks?context=board")
        .then((res) => (res.ok ? res.json() : []))
        .then((d) => setTasks(Array.isArray(d) ? d : []))
        .catch(() => {})
        .finally(() => {
          setTasksLoaded(true);
          setTasksLoading(false);
        });
    }
    if (activeTab === "calendar" && !meetingsLoaded && !meetingsLoading) {
      setMeetingsLoading(true);
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      fetch(`/api/calendar/events?start=${encodeURIComponent(startOfToday.toISOString())}`)
        .then((res) => (res.ok ? res.json() : []))
        .then((d) => setMeetings(Array.isArray(d) ? d : []))
        .catch(() => {})
        .finally(() => {
          setMeetingsLoaded(true);
          setMeetingsLoading(false);
        });
    }
    if (activeTab === "pvc" && !pvcLoaded && !pvcLoading) {
      setPvcLoading(true);
      fetch("/api/pvc/activities")
        .then((res) => (res.ok ? res.json() : { activities: [] }))
        .then((d) => setPvcActivities(Array.isArray(d) ? d : Array.isArray(d?.activities) ? d.activities : []))
        .catch(() => {})
        .finally(() => {
          setPvcLoaded(true);
          setPvcLoading(false);
        });
    }
    if (activeTab === "wiki" && !wikiLoaded && !wikiLoading) {
      setWikiLoading(true);
      fetch("/api/wiki")
        .then((res) => (res.ok ? res.json() : { documents: [] }))
        .then((d) => setWikiDocs(d.documents || []))
        .catch(() => {})
        .finally(() => {
          setWikiLoaded(true);
          setWikiLoading(false);
        });
    }
  }, [activeTab, tasksLoaded, tasksLoading, meetingsLoaded, meetingsLoading, pvcLoaded, pvcLoading, wikiLoaded, wikiLoading]);

  // Distinct Machine Types
  const machineTypes = useMemo(() => {
    return Array.from(new Set(machines.map((m) => m.type)));
  }, [machines]);

  // Calculate real-time dynamic status map for all machines
  const machineStatusMap = useMemo(() => {
    const map = new Map<string, string>();
    const now = new Date();
    for (const m of machines) {
      map.set(m.id, getDynamicStatus(m, bookings, now));
    }
    return map;
  }, [machines, bookings]);

  // Filtered Machines based on dynamic real-time availability
  const filteredMachines = useMemo(() => {
    return machines.filter((machine) => {
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchName = machine.name.toLowerCase().includes(query);
        const matchType = machine.type.toLowerCase().includes(query);
        const matchLocation = machine.location.toLowerCase().includes(query);
        const matchSlug = machine.slug.toLowerCase().includes(query);
        if (!matchName && !matchType && !matchLocation && !matchSlug) return false;
      }
      const dynStatus = machineStatusMap.get(machine.id) || "available";
      if (statusFilter !== "all") {
        if (statusFilter === "available" && dynStatus !== "available") return false;
        if (statusFilter === "in_use" && dynStatus !== "in_use" && dynStatus !== "booked") return false;
        if (statusFilter === "maintenance_pending" && dynStatus !== "maintenance_pending" && dynStatus !== "offline") return false;
      }
      if (typeFilter !== "all" && machine.type !== typeFilter) return false;
      if (unitFilter !== "all" && machine.ownerLevel3UnitId !== unitFilter) return false;
      return true;
    });
  }, [machines, searchQuery, statusFilter, typeFilter, unitFilter, machineStatusMap]);

  // User's active & upcoming bookings (strictly exclude expired bookings where endsAt <= now)
  const myBookings = useMemo(() => {
    if (!currentUser?.id) return [];
    const now = new Date();
    return bookings.filter(
      (b) =>
        b.userId === currentUser.id &&
        (b.status === "scheduled" || b.status === "active") &&
        new Date(b.endsAt) > now
    );
  }, [bookings, currentUser]);

  // Fleet Statistics computed from real-time dynamic availability
  const stats = useMemo(() => {
    const total = machines.length;
    let available = 0;
    let inUse = 0;
    let maintenance = 0;

    for (const m of machines) {
      const st = machineStatusMap.get(m.id) || "available";
      if (st === "available") {
        available++;
      } else if (st === "in_use" || st === "booked") {
        inUse++;
      } else if (st === "maintenance_pending" || st === "offline") {
        maintenance++;
      }
    }

    return { total, available, inUse, maintenance };
  }, [machines, machineStatusMap]);

  // Handle Quick Booking Submit
  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingMachine) return;
    if (!bookingStartsAt || !bookingEndsAt) {
      toast.error("Vui lòng chọn thời gian bắt đầu và kết thúc.");
      return;
    }
    const now = new Date();
    // Strictly prevent booking on past dates (allow 1 minute grace period for submission)
    if (new Date(bookingStartsAt).getTime() < now.getTime() - 60000) {
      toast.error("Mốc thời gian bắt đầu phải từ ngày nhấn đặt máy hoặc ngày sau, không được đặt máy ở thời điểm đã qua.");
      return;
    }
    if (new Date(bookingEndsAt).getTime() <= new Date(bookingStartsAt).getTime()) {
      toast.error("Thời gian kết thúc phải diễn ra sau thời gian bắt đầu.");
      return;
    }
    if (!experimentNotes.trim()) {
      toast.error("Vui lòng ghi rõ mục đích thí nghiệm / ca máy.");
      return;
    }

    setIsBookingSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("machineId", bookingMachine.id);
      formData.append("startsAt", bookingStartsAt);
      formData.append("endsAt", bookingEndsAt);
      formData.append("experimentNotes", experimentNotes.trim());
      formData.append("consumablesConfirmed", "on");
      formData.append("trainingAcknowledged", "on");
      formData.append("notificationAcknowledged", "on");

      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { Accept: "application/json" },
        body: formData,
      });

      if (res.ok) {
        const created = await res.json().catch(() => null);
        if (created?.id && currentUser?.id) {
          setBookings((prev) => [
            ...prev,
            {
              id: created.id,
              machineId: bookingMachine.id,
              userId: currentUser.id,
              startsAt: new Date(bookingStartsAt).toISOString(),
              endsAt: new Date(bookingEndsAt).toISOString(),
              status: "scheduled",
              experimentNotes: experimentNotes.trim(),
            },
          ]);
        }
        toast.success("Đặt lịch mượn thiết bị thành công.");
        setBookingMachine(null);
        router.refresh();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Không thể đặt lịch. Vui lòng kiểm tra lại khung giờ.");
      }
    } catch (error) {
      console.error("Booking error:", error);
      toast.error("Lỗi kết nối khi gửi yêu cầu.");
    } finally {
      setIsBookingSubmitting(false);
    }
  };

  // Live conflict check for Booking Modal + Waitlist handler
  const bookingModalHasConflict = useMemo(() => {
    if (!bookingMachine || !bookingStartsAt || !bookingEndsAt) return false;
    const s = new Date(bookingStartsAt);
    const e = new Date(bookingEndsAt);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e <= s) return false;
    const machineBookings = bookings.filter((b) => b.machineId === bookingMachine.id && b.status !== "canceled");
    const machineBuffers = machineBookings.map((b) => generatePostBookingBuffer(b, bookingMachine));
    return findConflicts(
      { machineId: bookingMachine.id, startsAt: s.toISOString(), endsAt: e.toISOString() },
      machineBookings,
      machineBuffers
    ).hasConflict;
  }, [bookingMachine, bookingStartsAt, bookingEndsAt, bookings]);

  const handleJoinWaitlist = async () => {
    if (!bookingMachine || !bookingStartsAt || !bookingEndsAt) return;
    setIsWaitlistSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("machineId", bookingMachine.id);
      formData.append("desiredStartsAt", bookingStartsAt);
      formData.append("desiredEndsAt", bookingEndsAt);
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { Accept: "application/json" },
        body: formData,
      });
      if (res.ok) {
        toast.success("Đã đăng ký Hàng chờ! Bạn sẽ được thông báo ngay khi ca máy này được hủy hoặc trả sớm.");
        setBookingMachine(null);
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Không thể đăng ký hàng chờ.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    } finally {
      setIsWaitlistSubmitting(false);
    }
  };

  // Handle QR code lookup / jump
  const handleQrLookup = (tokenToJump?: string) => {
    const token = (tokenToJump || qrInputToken).trim();
    if (!token) {
      toast.error("Vui lòng nhập mã định danh hoặc mã QR thiết bị.");
      return;
    }
    const matched = machines.find((m) => m.qrToken === token || m.slug === token || m.name.toLowerCase().includes(token.toLowerCase()));
    const targetToken = matched ? matched.qrToken : encodeURIComponent(token);
    router.push(`/scan/${targetToken}`);
    setQrModalOpen(false);
  };

  // Handle SOS Emergency Submit
  const handleSosSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sosMachineId) {
      toast.error("Vui lòng chọn thiết bị gặp sự cố.");
      return;
    }
    if (!sosMessage.trim()) {
      toast.error("Vui lòng nhập mô tả sự cố khẩn cấp.");
      return;
    }

    setIsSosSubmitting(true);
    try {
      const res = await fetch("/api/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          machineId: sosMachineId,
          message: sosMessage.trim(),
        }),
      });

      if (res.ok) {
        toast.success("Tín hiệu cứu nạn SOS đã được phát tới Kỹ thuật viên & Cán bộ an toàn.");
        setSosModalOpen(false);
        setSosMessage("");
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Không thể gửi báo cáo sự cố.");
      }
    } catch (err) {
      toast.error("Lỗi kết nối khi phát tín hiệu SOS.");
    } finally {
      setIsSosSubmitting(false);
    }
  };

  // Check in/out handlers for my bookings
  const handleCheckIn = async (bookingId: string) => {
    try {
      const res = await fetch(`/api/bookings/${bookingId}/check-in`, {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      if (res.ok) {
        const nowIso = new Date().toISOString();
        setBookings((prev) =>
          prev.map((b) => (b.id === bookingId ? { ...b, status: "active", actualStartedAt: nowIso } : b))
        );
        toast.success("Check-in nhận máy thành công.");
        router.refresh();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Không thể check-in lúc này.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    }
  };

  const handleCheckOut = async (bookingId: string) => {
    try {
      const res = await fetch(`/api/bookings/${bookingId}/check-out`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        const nowIso = new Date().toISOString();
        setBookings((prev) =>
          prev.map((b) => (b.id === bookingId ? { ...b, status: "completed", actualEndedAt: nowIso } : b))
        );
        toast.success("Check-out bàn giao máy thành công.");
        router.refresh();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Không thể check-out lúc này.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    }
  };

  return (
    <div className={styles.portalContainer}>
      {/* 1. Portal Sticky Header (Two-tier responsive layout) */}
      <header className={styles.portalHeader}>
        <div className={styles.headerTopRow}>
          <div className={styles.brandGroup}>
            <img src="/utt-logo-transparent.png" alt="UTT Logo" className={styles.brandLogo} />
            <div className={styles.brandTextGroup}>
              <div className={styles.brandTitle}>
                <span>UTT EquipHub</span>
                <span className={styles.brandBadge}>QR-First</span>
              </div>
              <div className={styles.brandSubtitle}>
                Nền tảng Quản trị Thiết bị, Phòng thí nghiệm & Nguồn lực Nghiên cứu
              </div>
            </div>
          </div>

          {/* Right Header Actions */}
          <div className={styles.headerActions}>
            {isEquipStaff && (
              <div style={{ position: "relative" }}>
                <button
                  type="button"
                  onClick={() => setAdminMenuOpen((v) => !v)}
                  className={styles.switchViewBtn}
                  style={{ borderColor: "rgba(251, 191, 36, 0.35)", color: "#fcd34d", cursor: "pointer" }}
                >
                  <Settings style={{ width: "0.85rem", height: "0.85rem", color: "#fbbf24" }} />
                  <span className={styles.switchViewText}>Quản trị TB</span>
                  <ChevronDown style={{ width: "0.8rem", height: "0.8rem" }} />
                </button>
                {adminMenuOpen && (
                  <div
                    onMouseLeave={() => setAdminMenuOpen(false)}
                    style={{
                      position: "absolute",
                      top: "calc(100% + 6px)",
                      left: "auto",
                      right: 0,
                      maxWidth: "calc(100vw - 1.5rem)",
                      minWidth: "205px",
                      background: "#151928",
                      border: "1px solid rgba(255, 255, 255, 0.14)",
                      borderRadius: "12px",
                      boxShadow: "0 16px 36px rgba(0, 0, 0, 0.7)",
                      padding: "0.4rem",
                      zIndex: 999,
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.2rem",
                    }}
                  >
                    {[
                      { href: "/admin/machines", label: "🏷️ Tài sản & Nhãn QR" },
                      { href: "/admin/maintenance", label: "🛠️ Bảo trì Thiết bị" },
                      { href: "/admin/consumables", label: "🧪 Vật tư Tiêu hao" },
                      { href: "/admin/training", label: "🎓 Đào tạo Vận hành" },
                      { href: "/admin/users", label: "👥 Thành viên TB" },
                      { href: "/admin/notifications", label: "🔔 Nhật ký Thông báo" },
                    ].map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setAdminMenuOpen(false)}
                        style={{
                          padding: "0.5rem 0.75rem",
                          borderRadius: "8px",
                          color: "#e2e8f0",
                          fontSize: "0.82rem",
                          fontWeight: 600,
                          textDecoration: "none",
                        }}
                      >
                        {item.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}

            <a href={taskDashboardUrl} className={styles.switchViewBtn} title="Chuyển sang Bảng Quản lý Công việc (Kanban Task)">
              <span>📋</span>
              <span className={styles.switchViewText}>Bảng Quản Lý Task</span>
            </a>

            <NotificationBell />

            <div className={styles.userBadge}>
              <div className={styles.userName} title={currentUser?.name || currentUser?.email || "Người dùng"}>
                {currentUser?.name || currentUser?.email || "Người dùng"}
              </div>
              <div className={styles.userRole}>{(currentUser?.role || "Thành viên").replace(/_/g, " ")}</div>
            </div>

            <button
              type="button"
              onClick={() => signOut({ callbackUrl: "/login" })}
              className={styles.logoutBtn}
              title="Đăng xuất khỏi hệ thống"
            >
              <LogOut style={{ width: "0.85rem", height: "0.85rem" }} />
              <span className={styles.logoutText}>Đăng xuất</span>
            </button>
          </div>
        </div>

        {/* Row 2: Navigation Tabs */}
        <nav className={styles.headerNav}>
          <button
            type="button"
            className={`${styles.navTabBtn} ${activeTab === "fleet" ? styles.navTabBtnActive : ""}`}
            onClick={() => setActiveTab("fleet")}
          >
            Thiết Bị QR ({machines.length})
          </button>
          <button
            type="button"
            className={`${styles.navTabBtn} ${activeTab === "my_bookings" ? styles.navTabBtnActive : ""}`}
            onClick={() => setActiveTab("my_bookings")}
          >
            Lượt Đặt Của Tôi ({myBookings.length})
          </button>
          <button
            type="button"
            className={`${styles.navTabBtn} ${activeTab === "tasks" ? styles.navTabBtnActive : ""}`}
            onClick={() => setActiveTab("tasks")}
          >
            Nhiệm Vụ
          </button>
          <button
            type="button"
            className={`${styles.navTabBtn} ${activeTab === "calendar" ? styles.navTabBtnActive : ""}`}
            onClick={() => setActiveTab("calendar")}
          >
            Lịch & Phòng Họp
          </button>
          <button
            type="button"
            className={`${styles.navTabBtn} ${activeTab === "pvc" ? styles.navTabBtnActive : ""}`}
            onClick={() => setActiveTab("pvc")}
          >
            PVCD
          </button>
          <button
            type="button"
            className={`${styles.navTabBtn} ${activeTab === "wiki" ? styles.navTabBtnActive : ""}`}
            onClick={() => setActiveTab("wiki")}
          >
            Wiki An Toàn
          </button>
        </nav>
      </header>

      {/* 2. Main Body */}
      <main className={styles.portalMain}>
        {/* HERO COMMAND SECTION (Always visible) */}
        <section className={styles.heroCard}>
          <div className={styles.heroTopRow}>
            <div className={styles.heroHeadingGroup}>
              <h1>Trung Tâm Điều Hành Thiết Bị Thí Nghiệm & Mã QR</h1>
              <p>
                Quét mã định danh QR trên thiết bị để nhận máy, kiểm tra an toàn hoặc đăng ký trước khung giờ vận hành.
              </p>
            </div>
            <div className={styles.heroButtonGroup}>
              <button type="button" className={styles.scanQrBtn} onClick={() => setQrModalOpen(true)}>
                Quét Mã QR Thiết Bị
              </button>
              <button type="button" className={styles.sosBtn} onClick={() => setSosModalOpen(true)}>
                Báo Cáo Sự Cố SOS
              </button>
            </div>
          </div>

          {/* Quick Fleet Statistics Counters */}
          <div className={styles.statsRow}>
            <div className={styles.statBox}>
              <div className={styles.statIconWrap} style={{ background: "rgba(56, 189, 248, 0.15)", color: "#38bdf8" }}>
                ALL
              </div>
              <div className={styles.statMeta}>
                <span className={styles.statValue}>{stats.total}</span>
                <span className={styles.statLabel}>Tổng số máy móc</span>
              </div>
            </div>

            <div className={styles.statBox}>
              <div className={styles.statIconWrap} style={{ background: "rgba(16, 185, 129, 0.15)", color: "#34d399" }}>
                OK
              </div>
              <div className={styles.statMeta}>
                <span className={styles.statValue}>{stats.available}</span>
                <span className={styles.statLabel}>Sẵn sàng tiếp nhận</span>
              </div>
            </div>

            <div className={styles.statBox}>
              <div className={styles.statIconWrap} style={{ background: "rgba(245, 158, 11, 0.15)", color: "#fbbf24" }}>
                BUSY
              </div>
              <div className={styles.statMeta}>
                <span className={styles.statValue}>{stats.inUse}</span>
                <span className={styles.statLabel}>Đang vận hành</span>
              </div>
            </div>

            <div className={styles.statBox}>
              <div className={styles.statIconWrap} style={{ background: "rgba(239, 68, 68, 0.15)", color: "#f87171" }}>
                MAINT
              </div>
              <div className={styles.statMeta}>
                <span className={styles.statValue}>{stats.maintenance}</span>
                <span className={styles.statLabel}>Đang bảo trì / Lỗi</span>
              </div>
            </div>
          </div>
        </section>

        {/* VIEW 1: FLEET DIRECTORY (MAIN / PRIMARY) */}
        {activeTab === "fleet" && (
          <>
            {/* Filter and Search Bar */}
            <div className={styles.filterBar}>
              <div className={styles.searchInputWrap}>
                <input
                  type="text"
                  placeholder="Tìm kiếm máy theo tên, mã hiệu, vị trí phòng lab..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={styles.searchInput}
                />
              </div>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className={styles.filterSelect}
              >
                <option value="all">Tất cả phân loại</option>
                {machineTypes.map((t) => (
                  <option key={t} value={t}>
                    {t.replace(/_/g, " ")}
                  </option>
                ))}
              </select>

              <select
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value)}
                className={styles.filterSelect}
              >
                <option value="all">Tất cả phòng lab / đơn vị</option>
                {orgUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>

              <div className={styles.statusFilterPills}>
                <button
                  type="button"
                  className={`${styles.pillBtn} ${statusFilter === "all" ? styles.pillBtnActive : ""}`}
                  onClick={() => setStatusFilter("all")}
                >
                  Tất cả
                </button>
                <button
                  type="button"
                  className={`${styles.pillBtn} ${statusFilter === "available" ? styles.pillBtnActive : ""}`}
                  onClick={() => setStatusFilter("available")}
                >
                  Sẵn sàng
                </button>
                <button
                  type="button"
                  className={`${styles.pillBtn} ${statusFilter === "in_use" ? styles.pillBtnActive : ""}`}
                  onClick={() => setStatusFilter("in_use")}
                >
                  Đang dùng
                </button>
                <button
                  type="button"
                  className={`${styles.pillBtn} ${statusFilter === "maintenance_pending" ? styles.pillBtnActive : ""}`}
                  onClick={() => setStatusFilter("maintenance_pending")}
                >
                  Cần bảo trì
                </button>
              </div>
            </div>

            {/* Machine Fleet Grid */}
            <div className={styles.machineGrid}>
              {filteredMachines.length === 0 ? (
                <div style={{ padding: "3rem", textAlign: "center", color: "#94a3b8", gridColumn: "1 / -1" }}>
                  Không tìm thấy thiết bị phù hợp với bộ lọc hiện tại.
                </div>
              ) : (
                filteredMachines.map((machine, idx) => {
                  const leadTech = profiles.find((p) => p.id === machine.leadTechnicianId);
                  const safetyOfficer = profiles.find((p) => p.id === machine.safetyOfficerId);
                  const unit = orgUnits.find((u) => u.id === machine.ownerLevel3UnitId);
                  const remaining = machine.maintenanceThresholdHours - machine.runtimeHours;
                  const runtimePct = Math.min(100, Math.max(0, (machine.runtimeHours / machine.maintenanceThresholdHours) * 100));

                  const currentStatus = machineStatusMap.get(machine.id) || "available";
                  let statusText = "Sẵn sàng";
                  let statusClass = styles.statusAvailable;
                  if (currentStatus === "in_use") {
                    statusText = "Đang sử dụng";
                    statusClass = styles.statusInUse;
                  } else if (currentStatus === "booked") {
                    statusText = "Đã đặt chỗ";
                    statusClass = styles.statusInUse;
                  } else if (currentStatus === "maintenance_pending") {
                    statusText = "Bảo trì";
                    statusClass = styles.statusMaintenance;
                  } else if (currentStatus === "offline") {
                    statusText = "Tạm ngưng";
                    statusClass = styles.statusOffline;
                  }

                  return (
                    <div key={machine.id} className={styles.machineCard}>
                      <MachineImageShowcase
                        machine={machine}
                        height={215}
                        variant="card"
                        enableZoom
                        priority={idx < 9}
                        onClickCard={() => setViewingMachine(machine)}
                      />
                      <div
                        className={styles.machineCardTop}
                        style={{ cursor: "pointer" }}
                        onClick={() => setViewingMachine(machine)}
                        title="Xem thông tin chi tiết máy"
                      >
                        <div className={styles.machineTitleWrap}>
                          <h3 className={styles.machineName}>{machine.name}</h3>
                          <div className={styles.machineType}>{machine.type.replace(/_/g, " ")}</div>
                        </div>
                        <span className={`${styles.statusBadge} ${statusClass}`}>{statusText}</span>
                      </div>

                      <div className={styles.metaList}>
                        <div className={styles.metaItem}>
                          <span className={styles.metaLabel}>Vị trí:</span>
                          <span className={styles.metaValue}>{machine.location}</span>
                        </div>
                        <div className={styles.metaItem}>
                          <span className={styles.metaLabel}>Đơn vị sở hữu:</span>
                          <span className={styles.metaValue}>{unit?.name || "Chưa phân bổ"}</span>
                        </div>
                        <div className={styles.metaItem}>
                          <span className={styles.metaLabel}>Kỹ thuật viên:</span>
                          <span className={styles.metaValue}>{leadTech?.fullName || leadTech?.email || "Chưa gán"}</span>
                        </div>
                        <div className={styles.metaItem}>
                          <span className={styles.metaLabel}>Đệm an toàn:</span>
                          <span className={styles.metaValue}>{machine.bufferMinutes} phút giữa các ca</span>
                        </div>
                      </div>

                      {/* Runtime vs Maintenance Progress Bar */}
                      <div className={styles.runtimeSection}>
                        <div className={styles.runtimeHeader}>
                          <span>Vận hành: {machine.runtimeHours.toFixed(1)}h / {machine.maintenanceThresholdHours.toFixed(0)}h</span>
                          <span style={{ color: remaining <= 0 ? "#f87171" : "#94a3b8" }}>
                            {remaining <= 0 ? "Đến hạn bảo dưỡng" : `Còn ${remaining.toFixed(0)}h`}
                          </span>
                        </div>
                        <div className={styles.runtimeTrack}>
                          <div
                            className={styles.runtimeFill}
                            style={{
                              width: `${runtimePct}%`,
                              background: remaining <= 0 ? "#ef4444" : runtimePct > 80 ? "#f59e0b" : "#38bdf8",
                            }}
                          />
                        </div>
                      </div>

                      {/* Actions */}
                      <div className={styles.cardActions}>
                        <button
                          type="button"
                          className={styles.btnBookNow}
                          onClick={() => setBookingMachine(machine)}
                        >
                          Đặt Máy
                        </button>
                        <button
                          type="button"
                          className={styles.btnSecondaryOutline}
                          onClick={() => setViewingMachine(machine)}
                        >
                          Xem Thông Tin
                        </button>
                        <Link href={`/scan/${machine.qrToken}`} className={styles.btnSecondaryOutline}>
                          Quét QR
                        </Link>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* VIEW 2: MY BOOKINGS */}
        {activeTab === "my_bookings" && (
          <section className={styles.activeBookingsSection}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>Các Ca Máy Của Bạn ({myBookings.length})</h2>
              <button
                type="button"
                className={styles.btnBookNow}
                style={{ flex: "none", padding: "0.4rem 1rem" }}
                onClick={() => setActiveTab("fleet")}
              >
                + Đăng Ký Thêm Ca Mới
              </button>
            </div>

            {myBookings.length === 0 ? (
              <div style={{ padding: "2.5rem", textAlign: "center", color: "#94a3b8" }}>
                Bạn hiện chưa có ca máy nào đã đặt hoặc đang chạy.
              </div>
            ) : (
              <div className={styles.bookingGrid}>
                {myBookings.map((b) => {
                  const m = machines.find((item) => item.id === b.machineId);
                  const isScheduled = b.status === "scheduled";
                  const isActive = b.status === "active";

                  return (
                    <div key={b.id} className={styles.bookingCard}>
                      <div className={styles.bookingCardHeader}>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", minWidth: 0 }}>
                          {m && <MachineImageShowcase machine={m} variant="thumb" height={50} />}
                          <div style={{ minWidth: 0 }}>
                            <div
                              className={styles.bookingMachineName}
                              style={{ cursor: m ? "pointer" : "default" }}
                              onClick={() => m && setViewingMachine(m)}
                              title={m ? "Xem thông tin thiết bị" : undefined}
                            >
                              {m?.name || "Thiết bị"}
                            </div>
                            <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>{m?.location}</div>
                          </div>
                        </div>
                        <span
                          className={`${styles.statusBadge} ${
                            isActive ? styles.statusInUse : styles.statusAvailable
                          }`}
                        >
                          {isActive ? "Đang chạy" : "Đã đặt chỗ"}
                        </span>
                      </div>

                      <div className={styles.bookingTime}>
                        Từ: {new Date(b.startsAt).toLocaleString("vi-VN")}
                        <br />
                        Đến: {new Date(b.endsAt).toLocaleString("vi-VN")}
                      </div>

                      <div style={{ fontSize: "0.8rem", color: "#cbd5e1" }}>
                        Mục đích: {b.experimentNotes}
                      </div>

                      <div className={styles.bookingActions}>
                        {isScheduled && (
                          <button
                            type="button"
                            className={styles.btnPrimarySm}
                            onClick={() => handleCheckIn(b.id)}
                          >
                            Check-in Nhận Máy
                          </button>
                        )}
                        {isActive && (
                          <button
                            type="button"
                            className={styles.btnWarningSm}
                            onClick={() => handleCheckOut(b.id)}
                          >
                            Check-out Trả Máy
                          </button>
                        )}
                        {m && (
                          <button
                            type="button"
                            onClick={() => setViewingMachine(m)}
                            className={styles.btnSecondaryOutline}
                            style={{ padding: "0.35rem 0.65rem", fontSize: "0.75rem" }}
                          >
                            Xem Thông Tin
                          </button>
                        )}
                        <Link href={`/bookings/${b.id}`} className={styles.btnSecondaryOutline} style={{ padding: "0.35rem 0.65rem", fontSize: "0.75rem" }}>
                          Chi tiết
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* VIEW 3: INTEGRATED SUB-MODULE - TASKS */}
        {activeTab === "tasks" && (
          <section className={styles.subModulesContainer}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>Nhiệm Vụ Cá Nhân & Công Việc Liên Quan</h2>
              <a href={taskDashboardUrl} className={styles.btnSecondaryOutline}>
                Mở Bảng Kanban Đầy Đủ
              </a>
            </div>

            {tasksLoading ? (
              <div style={{ padding: "2rem", textAlign: "center", color: "#94a3b8" }}>Đang tải danh sách nhiệm vụ...</div>
            ) : tasks.length === 0 ? (
              <div style={{ padding: "2rem", textAlign: "center", color: "#94a3b8" }}>
                Hiện không có nhiệm vụ nào cần xử lý.
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: "1rem" }}>
                {tasks.map((t) => (
                  <div key={t.id} style={{ background: "rgba(0,0,0,0.3)", padding: "1rem", borderRadius: "10px", border: "1px solid rgba(255,255,255,0.06)", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <span style={{ fontWeight: 700, color: "#fff" }}>{t.title}</span>
                      <span style={{ fontSize: "0.7rem", padding: "0.2rem 0.5rem", borderRadius: "4px", background: "rgba(56, 189, 248, 0.15)", color: "#38bdf8" }}>
                        {t.status}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>
                      Hạn chót: {t.dueDate ? new Date(t.dueDate).toLocaleDateString("vi-VN") : "Không có"}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "#cbd5e1" }}>
                      Ưu tiên: <strong>{t.priority}</strong> | Loại: {t.taskType}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* VIEW 4: INTEGRATED SUB-MODULE - CALENDAR & MEETINGS */}
        {activeTab === "calendar" && (
          <section className={styles.subModulesContainer}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>Lịch Họp & Đặt Phòng Trong Ngày</h2>
              <Link href="/dashboard/calendar" className={styles.btnSecondaryOutline}>
                Mở Lịch Biểu Toàn Diện
              </Link>
            </div>

            {meetingsLoading ? (
              <div style={{ padding: "2rem", textAlign: "center", color: "#94a3b8" }}>Đang tải lịch họp...</div>
            ) : meetings.length === 0 ? (
              <div style={{ padding: "2rem", textAlign: "center", color: "#94a3b8" }}>
                Hôm nay bạn không có lịch họp nào.
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: "1rem" }}>
                {meetings.map((ev) => (
                  <div key={ev.id} style={{ background: "rgba(0,0,0,0.3)", padding: "1rem", borderRadius: "10px", border: "1px solid rgba(255,255,255,0.06)", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                    <div style={{ fontWeight: 700, color: "#fff", fontSize: "0.95rem" }}>{ev.title}</div>
                    <div style={{ fontSize: "0.8rem", color: "#38bdf8" }}>
                      {new Date(ev.startTime).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })} -{" "}
                      {new Date(ev.endTime).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })} ngày{" "}
                      {new Date(ev.startTime).toLocaleDateString("vi-VN")}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>
                      Phòng: {ev.room?.name ? `${ev.room.name}${ev.room.capacity ? ` (${ev.room.capacity} chỗ)` : ""}` : "Trực tuyến"}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* VIEW 5: INTEGRATED SUB-MODULE - PVCD */}
        {activeTab === "pvc" && (
          <section className={styles.subModulesContainer}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>Phục Vụ Cộng Đồng & Kê Khai Tải Nghiên Cứu</h2>
              <Link href="/dashboard/pvc" className={styles.btnSecondaryOutline}>
                Mở Cổng Phê Duyệt PVCD
              </Link>
            </div>

            {pvcLoading ? (
              <div style={{ padding: "2rem", textAlign: "center", color: "#94a3b8" }}>Đang tải dữ liệu PVCD...</div>
            ) : pvcActivities.length === 0 ? (
              <div style={{ padding: "2rem", textAlign: "center", color: "#94a3b8" }}>
                Chưa có kê khai hoạt động cộng đồng nào.
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: "1rem" }}>
                {pvcActivities.map((act) => (
                  <div key={act.id} style={{ background: "rgba(0,0,0,0.3)", padding: "1rem", borderRadius: "10px", border: "1px solid rgba(255,255,255,0.06)", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                    <div style={{ fontWeight: 700, color: "#fff" }}>{act.activityName}</div>
                    <div style={{ fontSize: "0.8rem", color: "#34d399" }}>
                      Số giờ tín chỉ: {act.creditHours} hrs | Năm học: {act.academicYear}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>
                      Trạng thái: <strong>{act.status}</strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* VIEW 6: INTEGRATED SUB-MODULE - WIKI & SAFETY */}
        {activeTab === "wiki" && (
          <section className={styles.subModulesContainer}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>Cẩm Nang An Toàn & Sổ Tay Vận Hành Thiết Bị</h2>
              <Link href="/dashboard/wiki" className={styles.btnSecondaryOutline}>
                Mở Thư Viện Wiki Đầy Đủ
              </Link>
            </div>

            {wikiLoading ? (
              <div style={{ padding: "2rem", textAlign: "center", color: "#94a3b8" }}>Đang tải cẩm nang...</div>
            ) : wikiDocs.length === 0 ? (
              <div style={{ padding: "2rem", textAlign: "center", color: "#94a3b8" }}>
                Chưa có tài liệu wiki nào được khởi tạo.
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: "1rem" }}>
                {wikiDocs.map((doc) => (
                  <div key={doc.id} style={{ background: "rgba(0,0,0,0.3)", padding: "1rem", borderRadius: "10px", border: "1px solid rgba(255,255,255,0.06)", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                    <div style={{ fontWeight: 700, color: "#fff" }}>{doc.title}</div>
                    <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>
                      Cập nhật: {new Date(doc.updatedAt).toLocaleDateString("vi-VN")}
                    </div>
                    <Link href="/dashboard/wiki" style={{ color: "#38bdf8", fontSize: "0.8rem", textDecoration: "none", fontWeight: 600, marginTop: "0.25rem" }}>
                      Đọc tài liệu quy chuẩn
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* 3. TASK-STYLE MACHINE DETAILS MODAL */}
      {viewingMachine && (
        <div role="dialog" aria-modal="true" className={modalStyles.overlay} onClick={(e) => { if (e.target === e.currentTarget) setViewingMachine(null); }}>
          <div className={`${modalStyles.modal} ${modalStyles.largeModal}`} style={{ maxWidth: "960px", width: "94vw", maxHeight: "92vh" }}>
            <div className={modalStyles.header}>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                <div style={{ fontSize: "0.75rem", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                  <span>Thiết Bị Phòng Thí Nghiệm</span>
                  <span>/</span>
                  <span style={{ color: "#38bdf8" }}>{viewingMachine.type.replace(/_/g, " ")}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
                  <h2 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 800, color: "#ffffff" }}>
                    {viewingMachine.name}
                  </h2>
                  <StatusBadge status={getDynamicStatus(viewingMachine, bookings)} />
                </div>
                <div style={{ fontSize: "0.8rem", color: "#94a3b8", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                  <MapPin style={{ width: "0.9rem", height: "0.9rem", color: "#f97316" }} />
                  <span>Vị trí: {viewingMachine.location}</span>
                </div>
              </div>
              <button className={modalStyles.closeBtn} onClick={() => setViewingMachine(null)} title="Đóng">
                ×
              </button>
            </div>

            <div className={modalStyles.detailsContent} style={{ overflowY: "auto" }}>
              <div className={modalStyles.responsiveFormGrid}>
                {/* Left: Main Info */}
                <div className={modalStyles.mainInfo}>
                  <MachineImageShowcase machine={viewingMachine} height={280} variant="hero" enableZoom />
                  {/* Specifications Section */}
                  <div className={modalStyles.sectionZone}>
                    <h3>Thông Số Kỹ Thuật & Năng Lực Vận Hành</h3>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.75rem" }}>
                      <div style={{ background: "rgba(0,0,0,0.25)", padding: "0.65rem 0.85rem", borderRadius: "6px", border: "1px solid rgba(255,255,255,0.06)" }}>
                        <div style={{ fontSize: "0.7rem", color: "#94a3b8", textTransform: "uppercase", fontWeight: 700 }}>Mã QR Token</div>
                        <div style={{ fontSize: "0.85rem", color: "#38bdf8", fontWeight: 600, fontFamily: "monospace", marginTop: "0.2rem" }}>{viewingMachine.qrToken}</div>
                      </div>
                      {Object.entries(viewingMachine.specifications || {})
                        .filter(([key]) => key !== "imageUrl")
                        .map(([key, value]) => (
                        <div key={key} style={{ background: "rgba(0,0,0,0.25)", padding: "0.65rem 0.85rem", borderRadius: "6px", border: "1px solid rgba(255,255,255,0.06)" }}>
                          <div style={{ fontSize: "0.7rem", color: "#94a3b8", textTransform: "uppercase", fontWeight: 700 }}>{key}</div>
                          <div style={{ fontSize: "0.85rem", color: "#f1f5f9", fontWeight: 600, marginTop: "0.2rem" }}>{String(value)}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Safety Protocols */}
                  <div className={modalStyles.sectionZone}>
                    <h3>Quy Trình Vận Hành & An Toàn Bắt Buộc</h3>
                    {viewingMachine.safetyProtocols?.length > 0 ? (
                      <ul style={{ margin: 0, paddingLeft: "1.2rem", display: "flex", flexDirection: "column", gap: "0.5rem", color: "#cbd5e1", fontSize: "0.85rem" }}>
                        {viewingMachine.safetyProtocols.map((protocol, idx) => (
                          <li key={idx} style={{ lineHeight: 1.5 }}>{protocol}</li>
                        ))}
                      </ul>
                    ) : (
                      <p style={{ margin: 0, color: "#64748b", fontSize: "0.85rem" }}>Tuân thủ nội quy an toàn chung của phòng thí nghiệm.</p>
                    )}
                  </div>

                  {/* Supported Experiments */}
                  <div className={modalStyles.sectionZone}>
                    <h3>Các Bài Thí Nghiệm & Đề Tài Hỗ Trợ</h3>
                    {viewingMachine.supportedExperiments?.length > 0 ? (
                      <ul style={{ margin: 0, paddingLeft: "1.2rem", display: "flex", flexDirection: "column", gap: "0.4rem", color: "#cbd5e1", fontSize: "0.85rem" }}>
                        {viewingMachine.supportedExperiments.map((exp, idx) => (
                          <li key={idx} style={{ lineHeight: 1.5 }}>{exp}</li>
                        ))}
                      </ul>
                    ) : (
                      <p style={{ margin: 0, color: "#64748b", fontSize: "0.85rem" }}>Phục vụ các đề tài nghiên cứu và thực hành chuyên ngành của đơn vị.</p>
                    )}
                  </div>

                  {/* Recent / Upcoming Bookings Schedule */}
                  <div className={modalStyles.sectionZone}>
                    <h3>Lịch Đặt Máy Sắp Tới</h3>
                    {(() => {
                      const now = new Date();
                      const mBookings = bookings
                        .filter(b => b.machineId === viewingMachine.id && (b.status === "active" || b.status === "scheduled") && new Date(b.endsAt) > now)
                        .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
                      if (mBookings.length === 0) {
                        return <p style={{ margin: 0, color: "#64748b", fontSize: "0.85rem" }}>Chưa có ca đặt máy nào sắp tới. Máy đang hoàn toàn sẵn sàng.</p>;
                      }
                      return (
                        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                          {mBookings.slice(0, 5).map(b => (
                            <div key={b.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.6rem 0.85rem", background: "rgba(255,255,255,0.02)", borderRadius: "6px", border: "1px solid rgba(255,255,255,0.05)", fontSize: "0.825rem" }}>
                              <div>
                                <span style={{ fontWeight: 700, color: "#f8fafc" }}>
                                  {profiles.find(p => p.id === b.userId)?.fullName || "Người dùng"}
                                </span>
                                <span style={{ color: "#94a3b8", marginLeft: "0.6rem" }}>
                                  {new Date(b.startsAt).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })} - {new Date(b.endsAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
                                </span>
                              </div>
                              <span style={{ padding: "0.15rem 0.5rem", borderRadius: "4px", fontSize: "0.7rem", fontWeight: 700, textTransform: "uppercase", background: b.status === "active" ? "rgba(56,189,248,0.2)" : "rgba(255,255,255,0.06)", color: b.status === "active" ? "#38bdf8" : "#94a3b8" }}>
                                {b.status === "active" ? "Đang chạy" : "Đã đặt"}
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Right: Side Info (Task Modal Style Sidebar) */}
                <div className={modalStyles.sideInfo}>
                  <div className={modalStyles.metaItem}>
                    <span className={modalStyles.metaLabel}>Đơn Vị Quản Lý (Lab)</span>
                    <span className={modalStyles.metaValue}>
                      {orgUnits.find(u => u.id === viewingMachine.ownerLevel3UnitId)?.name || "Phòng Thí Nghiệm UTT"}
                    </span>
                  </div>

                  <div className={modalStyles.metaItem}>
                    <span className={modalStyles.metaLabel}>Cán Bộ Phụ Trách & Duyệt</span>
                    <span className={modalStyles.metaValue}>
                      {(() => {
                        const leaders = profiles.filter(p => p.orgUnitId === viewingMachine.ownerLevel3UnitId && (p.role === "leader" || p.role === "lead_technician" || p.role === "admin"));
                        return leaders.length > 0 ? leaders.map(l => l.fullName || l.email).join(", ") : "Ban Quản Trị Hệ Thống";
                      })()}
                    </span>
                  </div>

                  <div className={modalStyles.metaItem}>
                    <span className={modalStyles.metaLabel}>Số Giờ Chạy / Ngưỡng Bảo Trì</span>
                    <span className={modalStyles.metaValue}>
                      {viewingMachine.runtimeHours.toFixed(1)}h / {viewingMachine.maintenanceThresholdHours.toFixed(0)}h
                    </span>
                    <div style={{ width: "100%", height: "6px", background: "rgba(255,255,255,0.08)", borderRadius: "3px", overflow: "hidden", marginTop: "0.35rem" }}>
                      <div
                        style={{
                          height: "100%",
                          width: `${Math.min(100, Math.round((viewingMachine.runtimeHours / viewingMachine.maintenanceThresholdHours) * 100))}%`,
                          background: viewingMachine.runtimeHours >= viewingMachine.maintenanceThresholdHours ? "#ef4444" : "#f97316"
                        }}
                      />
                    </div>
                  </div>

                  <div className={modalStyles.metaItem}>
                    <span className={modalStyles.metaLabel}>Thời Gian Đệm An Toàn</span>
                    <span className={modalStyles.metaValue}>
                      {viewingMachine.bufferMinutes} phút giữa hai ca mượn
                    </span>
                  </div>

                  <div className={modalStyles.metaItem}>
                    <span className={modalStyles.metaLabel}>Điều Kiện Người Vận Hành</span>
                    <span className={modalStyles.metaValue} style={{ color: hasValidTraining(currentUser?.id, viewingMachine, trainingRecords) ? "#34d399" : "#fbbf24" }}>
                      {hasValidTraining(currentUser?.id, viewingMachine, trainingRecords) ? "Đã Xác Minh Chứng Chỉ Đào Tạo" : "Chưa Đào Tạo (Cần Kèm Cặp)"}
                    </span>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem", marginTop: "1rem" }}>
                    <button
                      type="button"
                      className={modalStyles.submitBtn}
                      onClick={() => {
                        const m = viewingMachine;
                        setViewingMachine(null);
                        setBookingMachine(m);
                      }}
                      style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.4rem" }}
                    >
                      <Calendar style={{ width: "0.95rem", height: "0.95rem" }} />
                      <span>Đặt Máy Ngay</span>
                    </button>

                    <Link
                      href={`/machines/calendar?machine=${viewingMachine.id}`}
                      className={modalStyles.cancelBtn}
                      style={{ textAlign: "center", textDecoration: "none", display: "flex", alignItems: "center", justifyContent: "center", gap: "0.4rem" }}
                    >
                      <Clock style={{ width: "0.9rem", height: "0.9rem" }} />
                      <span>Xem Lịch Biểu Tuần</span>
                    </Link>

                    <Link
                      href={`/scan/${viewingMachine.qrToken}`}
                      className={modalStyles.cancelBtn}
                      style={{ textAlign: "center", textDecoration: "none", display: "flex", alignItems: "center", justifyContent: "center", gap: "0.4rem" }}
                    >
                      <QrCode style={{ width: "0.9rem", height: "0.9rem" }} />
                      <span>Mở Trang Quét QR</span>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. TASK-STYLE BOOKING MODAL */}
      {bookingMachine && (
        <div role="dialog" aria-modal="true" className={modalStyles.overlay} onClick={(e) => { if (e.target === e.currentTarget) setBookingMachine(null); }}>
          <div className={`${modalStyles.modal} ${modalStyles.largeModal}`} style={{ maxWidth: "840px", width: "94vw", maxHeight: "92vh" }}>
            <div className={modalStyles.header}>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                <span style={{ fontSize: "0.75rem", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Đăng Ký Ca Mượn Thiết Bị / Đặt Máy
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
                  <h2 style={{ margin: 0, fontSize: "1.3rem", fontWeight: 800, color: "#ffffff" }}>
                    {bookingMachine.name}
                  </h2>
                  <StatusBadge status={getDynamicStatus(bookingMachine, bookings)} />
                </div>
              </div>
              <button className={modalStyles.closeBtn} onClick={() => setBookingMachine(null)} title="Đóng">
                ×
              </button>
            </div>

            <form onSubmit={handleBookingSubmit} className={modalStyles.form}>
              <div className={modalStyles.responsiveFormGrid}>
                {/* Form Controls */}
                <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                  {/* Quick duration presets */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                    <label style={{ fontSize: "0.75rem", color: "#94a3b8", textTransform: "uppercase", fontWeight: 700 }}>
                      Chọn nhanh thời lượng sử dụng:
                    </label>
                    <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                      {[1, 2, 3, 4, 8].map(hours => (
                        <button
                          key={hours}
                          type="button"
                          onClick={() => {
                            const now = new Date();
                            const currentStart = bookingStartsAt ? new Date(bookingStartsAt) : now;
                            // Ensure start time is not in the past
                            const start = currentStart.getTime() < now.getTime() - 60000 ? now : currentStart;
                            const startIso = new Date(start.getTime() - start.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
                            const end = new Date(start.getTime() + hours * 3600000);
                            const endIso = new Date(end.getTime() - end.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
                            setBookingStartsAt(startIso);
                            setBookingEndsAt(endIso);
                          }}
                          style={{
                            background: "rgba(255, 255, 255, 0.05)",
                            border: "1px solid rgba(255, 255, 255, 0.1)",
                            borderRadius: "6px",
                            padding: "0.3rem 0.65rem",
                            color: "#e2e8f0",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                            cursor: "pointer"
                          }}
                        >
                          +{hours} Giờ
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className={modalStyles.row}>
                    <div className={modalStyles.inputGroup}>
                      <label>Thời gian bắt đầu:</label>
                      <input
                        type="datetime-local"
                        required
                        min={currentMinDateTime}
                        value={bookingStartsAt}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBookingStartsAt(val);
                          // Automatically push end time forward if it falls before or equal to new start time
                          if (val && bookingEndsAt && new Date(bookingEndsAt).getTime() <= new Date(val).getTime()) {
                            const newEnd = new Date(new Date(val).getTime() + 2 * 3600000);
                            const newEndIso = new Date(newEnd.getTime() - newEnd.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
                            setBookingEndsAt(newEndIso);
                          }
                        }}
                      />
                    </div>
                    <div className={modalStyles.inputGroup}>
                      <label>Thời gian kết thúc:</label>
                      <input
                        type="datetime-local"
                        required
                        min={bookingStartsAt || currentMinDateTime}
                        value={bookingEndsAt}
                        onChange={(e) => setBookingEndsAt(e.target.value)}
                      />
                    </div>
                  </div>

                  {bookingModalHasConflict && (
                    <div style={{ background: "rgba(239, 68, 68, 0.12)", border: "1px solid rgba(239, 68, 68, 0.35)", borderRadius: "8px", padding: "0.75rem 1rem", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                      <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "#f87171" }}>
                        ⚠ Khung giờ này đã có người đặt hoặc trùng thời gian đệm ({bookingMachine.bufferMinutes} phút).
                      </div>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
                        <span style={{ fontSize: "0.75rem", color: "#cbd5e1" }}>
                          Bạn có thể chọn giờ khác hoặc đăng ký Hàng chờ để nhận thông báo ngay khi ca này trống.
                        </span>
                        <button
                          type="button"
                          disabled={isWaitlistSubmitting}
                          onClick={handleJoinWaitlist}
                          style={{ background: "rgba(56, 189, 248, 0.2)", border: "1px solid rgba(56, 189, 248, 0.45)", color: "#38bdf8", borderRadius: "6px", padding: "0.35rem 0.75rem", fontSize: "0.75rem", fontWeight: 700, cursor: "pointer", minHeight: "34px" }}
                        >
                          {isWaitlistSubmitting ? "Đang đăng ký..." : "🔔 Đăng ký Hàng chờ (Waitlist)"}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className={modalStyles.inputGroup}>
                    <label>Mục đích nghiên cứu / Bài thí nghiệm:</label>
                    <textarea
                      required
                      rows={4}
                      value={experimentNotes}
                      onChange={(e) => setExperimentNotes(e.target.value)}
                      placeholder="Mô tả cụ thể tên đề tài nghiên cứu, thông số mẫu đo hoặc mục đích sử dụng máy..."
                    />
                  </div>

                  <div style={{ background: "rgba(249, 115, 22, 0.08)", padding: "0.75rem 1rem", borderRadius: "8px", border: "1px solid rgba(249, 115, 22, 0.2)", fontSize: "0.75rem", color: "#fdba74", lineHeight: 1.5 }}>
                    Quy tắc phòng thí nghiệm: Thiết bị tự động khóa khoảng đệm {bookingMachine.bufferMinutes} phút sau ca máy để bảo dưỡng, vệ sinh và khử trùng cảm biến.
                  </div>
                </div>

                {/* Sidebar Summary (Task Modal Side Info) */}
                <div className={modalStyles.sideInfo}>
                  <MachineImageShowcase machine={bookingMachine} height={165} variant="hero" enableZoom />
                  <div className={modalStyles.metaItem}>
                    <span className={modalStyles.metaLabel}>Thiết Bị</span>
                    <span className={modalStyles.metaValue}>{bookingMachine.name}</span>
                  </div>

                  <div className={modalStyles.metaItem}>
                    <span className={modalStyles.metaLabel}>Vị Trí Vận Hành</span>
                    <span className={modalStyles.metaValue}>{bookingMachine.location}</span>
                  </div>

                  <div className={modalStyles.metaItem}>
                    <span className={modalStyles.metaLabel}>Người Đăng Ký</span>
                    <span className={modalStyles.metaValue}>{currentUser?.name || currentUser?.email || "Người dùng"}</span>
                  </div>

                  <div className={modalStyles.metaItem}>
                    <span className={modalStyles.metaLabel}>Chứng Chỉ Vận Hành</span>
                    <span className={modalStyles.metaValue} style={{ color: hasValidTraining(currentUser?.id, bookingMachine, trainingRecords) ? "#34d399" : "#fbbf24" }}>
                      {hasValidTraining(currentUser?.id, bookingMachine, trainingRecords) ? "Hợp Lệ (Đã Qua Đào Tạo)" : "Cần Cán Bộ Hướng Dẫn Kèm"}
                    </span>
                  </div>

                  <div className={modalStyles.metaItem}>
                    <span className={modalStyles.metaLabel}>Quy Trình Duyệt</span>
                    <span className={modalStyles.metaValue} style={{ fontSize: "0.8rem", color: "#94a3b8" }}>
                      Yêu cầu sẽ tự động được gửi tới Trưởng đơn vị quản lý phòng máy để xét duyệt.
                    </span>
                  </div>

                  <div style={{ marginTop: "auto", paddingTop: "0.75rem" }}>
                    <button
                      type="button"
                      className={modalStyles.cancelBtn}
                      onClick={() => {
                        const m = bookingMachine;
                        setBookingMachine(null);
                        setViewingMachine(m);
                      }}
                      style={{ width: "100%", textAlign: "center", fontSize: "0.8rem", padding: "0.55rem" }}
                    >
                      Xem Chi Tiết & Thông Số Máy
                    </button>
                  </div>
                </div>
              </div>

              <div className={modalStyles.actions}>
                <button type="button" className={modalStyles.cancelBtn} onClick={() => setBookingMachine(null)}>
                  Hủy Bỏ
                </button>
                <button type="submit" disabled={isBookingSubmitting || bookingModalHasConflict} className={modalStyles.submitBtn} style={{ opacity: bookingModalHasConflict ? 0.45 : 1, cursor: bookingModalHasConflict ? "not-allowed" : "pointer" }}>
                  {isBookingSubmitting ? "Đang Lưu Yêu Cầu..." : "Xác Nhận Đặt Máy"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QR SCANNER / CODE LOOKUP MODAL */}
      {qrModalOpen && (
        <div className={styles.modalBackdrop}>
          <div className={styles.modalContent}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}>Nhận Diện Mã QR Thiết Bị</h3>
              <button type="button" className={styles.modalCloseBtn} onClick={() => setQrModalOpen(false)}>
                ×
              </button>
            </div>

            <div className={styles.modalBody}>
              <p style={{ fontSize: "0.85rem", color: "#94a3b8", margin: 0 }}>
                Nhập mã QR Token hoặc mã định danh của máy dán tại phòng thí nghiệm:
              </p>

              <div className={styles.formGroup}>
                <input
                  type="text"
                  placeholder="Ví dụ: qr-laser-01, qr-cnc-02, hoặc dán mã QR Token..."
                  value={qrInputToken}
                  onChange={(e) => setQrInputToken(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleQrLookup()}
                  className={styles.formInput}
                  autoFocus
                />
              </div>

              {/* Quick Jump List from available machines */}
              <div style={{ fontSize: "0.75rem", color: "#94a3b8", marginTop: "0.25rem", fontWeight: 600 }}>
                Hoặc chạm vào hình thiết bị để mở nhanh trạm quét:
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: "0.5rem", maxHeight: "240px", overflowY: "auto", paddingRight: "4px" }}>
                {machines.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleQrLookup(m.qrToken)}
                    style={{
                      background: "rgba(255,255,255,0.04)",
                      border: "1px solid rgba(255,255,255,0.1)",
                      borderRadius: "8px",
                      color: "#e2e8f0",
                      fontSize: "0.76rem",
                      padding: "0.35rem 0.5rem",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "0.55rem",
                      textAlign: "left",
                    }}
                  >
                    <MachineImageShowcase machine={m} variant="thumb" height={38} />
                    <span style={{ minWidth: 0, overflow: "hidden" }}>
                      <span style={{ display: "block", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {m.name}
                      </span>
                      <span style={{ display: "block", fontSize: "0.68rem", color: "#94a3b8" }}>{m.location}</span>
                    </span>
                  </button>
                ))}
              </div>

              <div className={styles.modalActions}>
                <button type="button" className={styles.btnSecondaryOutline} onClick={() => setQrModalOpen(false)}>
                  Đóng
                </button>
                <button type="button" className={styles.scanQrBtn} onClick={() => handleQrLookup()}>
                  Xác Nhận Quét
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SOS EMERGENCY ALERT MODAL */}
      {sosModalOpen && (
        <div className={styles.modalBackdrop}>
          <div className={styles.modalContent} style={{ borderColor: "rgba(239, 68, 68, 0.4)" }}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle} style={{ color: "#f87171" }}>Báo Cáo Sự Cố Khẩn Cấp (SOS Alert)</h3>
              <button type="button" className={styles.modalCloseBtn} onClick={() => setSosModalOpen(false)}>
                ×
              </button>
            </div>

            <form onSubmit={handleSosSubmit} className={styles.modalBody}>
              <p style={{ fontSize: "0.8rem", color: "#fca5a5", margin: 0 }}>
                Cảnh báo sẽ ngay lập tức được gửi tới Kỹ thuật viên trưởng và Cán bộ phụ trách an toàn của phòng lab.
              </p>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Chọn máy gặp sự cố:</label>
                <select
                  value={sosMachineId}
                  onChange={(e) => setSosMachineId(e.target.value)}
                  className={styles.formInput}
                >
                  {machines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.location})
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Mô tả chi tiết sự cố:</label>
                <textarea
                  required
                  rows={4}
                  value={sosMessage}
                  onChange={(e) => setSosMessage(e.target.value)}
                  placeholder="Mô tả sự cố: Cháy nổ, rò rỉ điện, kẹt cơ khí, hết vật tư khẩn cấp..."
                  className={styles.formInput}
                  style={{ resize: "vertical" }}
                />
              </div>

              <div className={styles.modalActions}>
                <button type="button" className={styles.btnSecondaryOutline} onClick={() => setSosModalOpen(false)}>
                  Hủy bỏ
                </button>
                <button type="submit" disabled={isSosSubmitting} className={styles.sosBtn} style={{ background: "#ef4444", color: "#fff" }}>
                  {isSosSubmitting ? "Đang phát tín hiệu..." : "Phát Tín Hiệu SOS Ngay"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
