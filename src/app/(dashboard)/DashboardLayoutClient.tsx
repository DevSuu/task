"use client";

import type { Session } from "next-auth";
import { useSession, signOut } from "next-auth/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import styles from "./layout.module.css";
import NotificationBell from "@/components/NotificationBell";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import TaskDetailsModal from "@/components/TaskDetailsModal";
import { Pin, Settings, ChevronDown, ChevronUp, SlidersHorizontal, GripVertical, CornerDownRight, LogOut, QrCode, CalendarDays, Layers, ExternalLink, ShieldCheck, Languages, Smartphone, X } from "lucide-react";
import VisualTranslator from "@/components/VisualTranslator";

interface TabItem {
  id: string;
  href: string;
  labelVi: string;
  labelEn: string;
  category: string;
  icon: string;
  adminOnly?: boolean;
}

const ALL_TABS: TabItem[] = [
  // 1. Nhóm Công việc & Lịch trình (Work & Planning)
  { id: "board", href: "/dashboard", labelVi: "Bảng Kanban", labelEn: "Kanban Board", category: "personal", icon: "📋" },
  { id: "calendar", href: "/dashboard/calendar", labelVi: "Lịch biểu", labelEn: "Calendar", category: "personal", icon: "📅" },
  { id: "roadmap", href: "/dashboard/roadmap", labelVi: "Lộ trình", labelEn: "Roadmap", category: "personal", icon: "🗺️" },

  // 2. Nhóm Cơ sở vật chất & Đặt chỗ (Facilities & Resources)
  { id: "rooms", href: "/dashboard/rooms", labelVi: "Phòng họp", labelEn: "Rooms", category: "resources", icon: "🏢" },
  { id: "equipment", href: "/machines", labelVi: "Danh mục Thiết bị", labelEn: "Machine Directory", category: "resources", icon: "⚙️" },
  { id: "equip_calendar", href: "/machines/calendar", labelVi: "Lịch Thiết bị", labelEn: "Equip Calendar", category: "resources", icon: "📅" },
  { id: "wiki", href: "/dashboard/wiki", labelVi: "Tài liệu (Wiki)", labelEn: "Wiki", category: "resources", icon: "📖" },

  // 3. Nhóm Hiệu suất & Nhân sự (Performance & Team)
  { id: "pvc", href: "/dashboard/pvc", labelVi: "PVCD", labelEn: "PVCD", category: "overview", icon: "📈" },
  { id: "analytics", href: "/dashboard/analytics", labelVi: "Thống kê", labelEn: "Analytics", category: "overview", icon: "📊" },
  { id: "team", href: "/dashboard/team", labelVi: "Thành viên", labelEn: "Team", category: "overview", icon: "👥" },

  // 4. Nhóm Quản trị & Vận hành (Administration & Maintenance)
  { id: "admin", href: "/dashboard/admin", labelVi: "Quản trị", labelEn: "Admin", category: "admin", icon: "👑", adminOnly: true },
  { id: "equip_assets", href: "/admin/machines", labelVi: "Tài sản QR", labelEn: "Assets QR", category: "admin", icon: "🏷️", adminOnly: true },
  { id: "equip_users", href: "/admin/users", labelVi: "Thành viên TB", labelEn: "Equip Users", category: "admin", icon: "👥", adminOnly: true },
  { id: "equip_training", href: "/admin/training", labelVi: "Đào tạo TB", labelEn: "Equip Training", category: "admin", icon: "🎓", adminOnly: true },
  { id: "equip_maintenance", href: "/admin/maintenance", labelVi: "Bảo trì TB", labelEn: "Equip Maintenance", category: "admin", icon: "🛡️", adminOnly: true },
  { id: "equip_consumables", href: "/admin/consumables", labelVi: "Vật tư TB", labelEn: "Equip Consumables", category: "admin", icon: "📦", adminOnly: true },
  { id: "equip_notifications", href: "/admin/notifications", labelVi: "Thông báo TB", labelEn: "Equip Notifications", category: "admin", icon: "🔔", adminOnly: true },
  { id: "trash", href: "/dashboard/trash", labelVi: "Thùng rác", labelEn: "Trash", category: "admin", icon: "🗑️" },
];

const CATEGORIES = [
  { id: "personal", labelVi: "Công việc", labelEn: "Work", emoji: "📋" },
  { id: "resources", labelVi: "Cơ sở vật chất", labelEn: "Facilities", emoji: "🏢" },
  { id: "overview", labelVi: "Tổng quan & KPI", labelEn: "Overview & KPI", emoji: "📊" },
  { id: "admin", labelVi: "Quản trị", labelEn: "Admin", emoji: "👑" },
];

export default function DashboardLayoutClient({
  children,
  initialSession = null,
}: {
  children: React.ReactNode;
  initialSession?: Session | null;
}) {
  const { data: clientSession, status } = useSession();
  const session = clientSession ?? initialSession ?? null;
  const pathname = usePathname();
  const [selectedTask, setSelectedTask] = useState<any | null>(null);
  const { t, language, setLanguage, editModeEnabled, setEditModeEnabled, impersonatedRole, setImpersonatedRole } = useLanguage();
  const [profile, setProfile] = useState<any>(null);
  const [adminToolbarCollapsed, setAdminToolbarCollapsed] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("admin_toolbar_minimized");
      if (saved !== null) return saved === "true";
    }
    return true;
  });

  const toggleAdminToolbar = (collapsed: boolean) => {
    setAdminToolbarCollapsed(collapsed);
    if (typeof window !== "undefined") {
      localStorage.setItem("admin_toolbar_minimized", String(collapsed));
    }
  };

  const userId = session?.user?.id;
  useEffect(() => {
    if (userId) {
      fetch("/api/users")
        .then((res) => res.json())
        .then((data) => {
          if (Array.isArray(data)) {
            const me = data.find((u: any) => u.id === userId);
            if (me) {
              setProfile(me);
            }
          }
        })
        .catch((err) => console.error("Error fetching user profile", err));
    }
  }, [userId]);

  const [isQrDomain, setIsQrDomain] = useState(false);
  const [isI4tHost, setIsI4tHost] = useState(false);
  const [isEmbeddedMobile, setIsEmbeddedMobile] = useState(false);
  const [isNativeIos, setIsNativeIos] = useState(false);
  const [equipAdminMenuOpen, setEquipAdminMenuOpen] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined") {
      const host = window.location.hostname;
      if (host.startsWith("qr.") || host.includes("qr.i4t.pro.vn")) {
        setIsQrDomain(true);
      }
      if (host.endsWith(".i4t.pro.vn") || host === "i4t.pro.vn") {
        setIsI4tHost(true);
      }
      const inIframe = window.self !== window.top;
      const hasSimParam = window.location.search.includes("mobileSim=1");
      const nativeBridge = Boolean((window as unknown as { __UTT_NATIVE_IOS__?: boolean }).__UTT_NATIVE_IOS__);
      setIsEmbeddedMobile(inIframe || hasSimParam || nativeBridge);
      setIsNativeIos(nativeBridge);
    }
  }, []);

  const handleOpenQuickQr = () => {
    const win = window as unknown as { uttOpenNativeQr?: () => void };
    if (typeof win.uttOpenNativeQr === "function") {
      win.uttOpenNativeQr();
      return;
    }
    window.location.href = "/hub";
  };

  const isEquipOrQr = Boolean(pathname === "/hub" || isQrDomain);
  const effectiveRoleLower = String(impersonatedRole || profile?.role || session?.user?.role || "").toLowerCase();
  const isEquipStaff = Boolean(
    effectiveRoleLower === "admin" ||
    effectiveRoleLower === "lead_technician" ||
    effectiveRoleLower === "safety_officer" ||
    effectiveRoleLower === "supporting_staff" ||
    profile?.equipHubRole === "lead_technician" ||
    profile?.equipHubRole === "safety_officer" ||
    profile?.equipHubRole === "supporting_staff"
  );

  const cleanRole = (label: string) => {
    return (label || "").replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, "").trim();
  };

  const getAcademicDetails = () => {
    const activeRole = impersonatedRole || (profile ? profile.role : session?.user?.role) || "";
    if (!profile && !impersonatedRole) return { roleLabel: session?.user?.role || "", unitLabel: "" };
    
    let roleLabel = "";
    let unitLabel = "";
    
    const roleUpper = activeRole;
    const hasOrgUnit = profile?.orgUnit;
    
    if (roleUpper === "Admin") {
      roleLabel = t.roles?.admin || (language === "vi" ? "👑 Quản trị Trường (LV1)" : "👑 Admin (LV1)");
      unitLabel = t.roles?.adminUnit || (language === "vi" ? "Ban Giám Hiệu" : "University Board");
    } else if (roleUpper === "Leader" && hasOrgUnit && hasOrgUnit.level === 2) {
      roleLabel = t.roles?.dean || (language === "vi" ? "🏛️ Trưởng Khoa/Phòng (LV2)" : "🏛️ Dean (LV2)");
      unitLabel = hasOrgUnit.name;
    } else if (roleUpper === "Leader" && hasOrgUnit && hasOrgUnit.level === 3) {
      roleLabel = t.roles?.head || (language === "vi" ? "🏢 Trưởng Bộ môn (LV3)" : "🏢 Head (LV3)");
      unitLabel = hasOrgUnit.name;
    } else if (roleUpper === "Leader") {
      roleLabel = t.roles?.leader || (language === "vi" ? "💼 Trưởng đơn vị (LV2-3)" : "💼 Leader (LV2-3)");
      unitLabel = hasOrgUnit?.name || "";
    } else if (roleUpper === "Lecturer" || roleUpper === "lecturer") {
      roleLabel = t.roles?.lecturer || (language === "vi" ? "👨‍🏫 Giảng viên (LV4)" : "👨‍🏫 Lecturer (LV4)");
      unitLabel = hasOrgUnit?.name || "";
    } else if (roleUpper === "Researcher" || roleUpper === "researcher") {
      roleLabel = t.roles?.researcher || (language === "vi" ? "🔬 Nghiên cứu viên (LV4)" : "🔬 Researcher (LV4)");
      unitLabel = hasOrgUnit?.name || "";
    } else if (roleUpper === "LeadTechnician" || roleUpper === "lead_technician" || roleUpper === "supporting_staff" || roleUpper === "SupportingStaff") {
      roleLabel = t.roles?.technician || (language === "vi" ? "🛠️ Kỹ thuật viên (LV4)" : "🛠️ Technician (LV4)");
      unitLabel = hasOrgUnit?.name || "";
    } else if (roleUpper === "SafetyOfficer" || roleUpper === "safety_officer") {
      roleLabel = t.roles?.safetyOfficer || (language === "vi" ? "🛡️ Giám sát an toàn (LV4)" : "🛡️ Safety Officer (LV4)");
      unitLabel = hasOrgUnit?.name || "";
    } else if (roleUpper === "Student" || roleUpper === "student") {
      roleLabel = t.roles?.student || (language === "vi" ? "🎓 Sinh viên (LV5)" : "🎓 Student (LV5)");
      unitLabel = hasOrgUnit?.name || "";
    } else {
      roleLabel = `${profile.role} (LV4)`;
      unitLabel = hasOrgUnit?.name || "";
    }
    
    return { roleLabel, unitLabel };
  };

  const { roleLabel, unitLabel } = getAcademicDetails();

  // Toolbar state
  const [pinnedIds, setPinnedIds] = useState<string[]>(["board", "calendar"]);
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const dropdownRefs = useRef<{ [key: string]: HTMLDivElement | null }>({});
  const mobileDrawerRef = useRef<HTMLDivElement | null>(null);

  // Load custom toolbar configurations
  useEffect(() => {
    const saved = localStorage.getItem("utt_smart_nav_pins");
    if (saved) {
      try {
        setPinnedIds(JSON.parse(saved));
      } catch (e) {
        console.error("Failed to load nav config", e);
      }
    }
  }, []);

  // Handle click outside to close dropdowns
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      let isInside = false;
      Object.values(dropdownRefs.current).forEach((ref) => {
        if (ref && ref.contains(event.target as Node)) {
          isInside = true;
        }
      });
      // Include mobile drawer in the safety check to prevent it from unmounting instantly when user touches inside it
      if (mobileDrawerRef.current && mobileDrawerRef.current.contains(event.target as Node)) {
        isInside = true;
      }
      if (!isInside) {
        setActiveDropdown(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Close all drawers and dropdowns smoothly on pathname change to prevent race conditions during Next.js client routing
  useEffect(() => {
    setActiveDropdown(null);
    setIsCustomizerOpen(false);
  }, [pathname]);

  const savePins = (ids: string[]) => {
    setPinnedIds(ids);
    localStorage.setItem("utt_smart_nav_pins", JSON.stringify(ids));
  };

  if (!session && status === "loading") {
    return <div className={styles.loading}>{t.common.loading}</div>;
  }

  if (!session) {
    return null; // Let middleware handle redirect
  }

  const userRole = impersonatedRole || session?.user?.role || "";
  const isAdmin = userRole === "Admin" || userRole === "admin";
  const isLeadTech = userRole === "lead_technician" || userRole === "LeadTechnician" || userRole === "supporting_staff" || userRole === "SupportingStaff";
  const isSafetyOfficer = userRole === "safety_officer" || userRole === "SafetyOfficer";
  const isLeader = userRole === "leader" || userRole === "Leader" || roleLabel.includes("Trưởng") || roleLabel.includes("Dean") || roleLabel.includes("Head");

  // Filter available tabs by user role utilizing EquipHub specs
  const availableTabs = ALL_TABS.filter((tab) => {
    if (tab.id === "equip_assets" || tab.id === "equip_notifications") {
      return isAdmin || isLeadTech;
    }
    if (tab.id === "equip_users") {
      return isAdmin || isLeadTech || isLeader;
    }
    if (tab.id === "equip_training") {
      return isAdmin || isLeadTech || isSafetyOfficer;
    }
    if (tab.id === "equip_maintenance" || tab.id === "equip_consumables") {
      return isAdmin || isLeadTech || userRole.toLowerCase().includes("staff") || userRole.toLowerCase().includes("technician");
    }
    if (tab.adminOnly) {
      return isAdmin;
    }
    return true;
  });

  // Helper to fetch unpinned tabs for dropdown grouping
  const getUnpinnedByCategory = (catId: string) => {
    return availableTabs.filter((tab) => tab.category === catId && !pinnedIds.includes(tab.id));
  };

  const visibleCategories = CATEGORIES.filter((cat) => {
    const unpinnedItems = getUnpinnedByCategory(cat.id);
    return unpinnedItems.length > 0;
  });

  // Map pinned tabs in their custom sorted order
  const pinnedTabs = pinnedIds
    .map((id) => availableTabs.find((t) => t.id === id))
    .filter((tab): tab is TabItem => !!tab);

  const getTabLabel = (tab: TabItem) => {
    const localized = t.nav[tab.id as keyof typeof t.nav];
    return localized || (language === "vi" ? tab.labelVi : tab.labelEn);
  };

  // Drag and drop event handlers
  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;
    setDragOverIndex(index);

    const newPinnedIds = [...pinnedIds];
    const draggedItem = newPinnedIds[draggedIndex];
    newPinnedIds.splice(draggedIndex, 1);
    newPinnedIds.splice(index, 0, draggedItem);

    setDraggedIndex(index);
    setPinnedIds(newPinnedIds);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
    savePins(pinnedIds);
  };

  // Pin/Unpin action
  const togglePin = (id: string) => {
    if (pinnedIds.includes(id)) {
      if (pinnedIds.length <= 1) {
        alert(language === "vi" ? "Bạn phải giữ ít nhất 1 tab ghim trên thanh công cụ!" : "You must keep at least 1 pinned tab!");
        return;
      }
      savePins(pinnedIds.filter((pId) => pId !== id));
    } else {
      savePins([...pinnedIds, id]);
    }
  };

  const handleSelectTaskFromNotification = async (taskId: string) => {
    try {
      const res = await fetch(`/api/tasks/${taskId}`);
      if (res.ok) {
        const task = await res.json();
        setSelectedTask(task);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const pinAll = () => {
    savePins(availableTabs.map((t) => t.id));
  };

  const resetToDefaultPins = () => {
    savePins(["board", "calendar"]);
  };

  // Helper to check active path
  const isTabActive = (tab: TabItem) => {
    if (tab.id === "board") {
      return pathname === "/dashboard";
    }
    if (tab.id === "equip_calendar") {
      return pathname === "/machines/calendar";
    }
    if (tab.id === "equipment") {
      return pathname === "/machines" || (pathname.startsWith("/machines/") && pathname !== "/machines/calendar");
    }
    return pathname === tab.href;
  };

  return (
    <div className={styles.container}>
      <header className={styles.navbar}>
        <div className={styles.navbarInner}>
          {isEquipOrQr ? (
            <>
              <Link href="/hub" className={styles.brand} title="UTT EquipHub">
                <img 
                  src="/utt-logo-icon.png" 
                  alt="UTT Logo" 
                  className={styles.uttLogoImg}
                />
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <span className={styles.brandText} style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    UTT EquipHub
                    <span style={{
                      fontSize: "0.65rem",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      padding: "0.15rem 0.5rem",
                      borderRadius: "9999px",
                      background: "linear-gradient(135deg, #f97316, #ea580c)",
                      color: "#ffffff",
                      letterSpacing: "0.05em"
                    }}>
                      Lab
                    </span>
                  </span>
                  <span style={{ fontSize: "0.7rem", color: "#94a3b8", fontWeight: 500 }}>
                    {language === "vi" ? "Cổng Điều Hành Thiết Bị" : "Lab Equipment Portal"}
                  </span>
                </div>
              </Link>

              <nav className={styles.navLinks}>
                <Link
                  href="/hub"
                  className={`${styles.pinnedTab} ${pathname === "/hub" ? styles.pinnedTabActive : ""}`}
                >
                  <QrCode style={{ width: "0.95rem", height: "0.95rem", color: "#38bdf8" }} />
                  <span>{language === "vi" ? "Trang chủ QR Hub" : "QR Hub Home"}</span>
                </Link>

                <Link
                  href="/machines/calendar"
                  className={`${styles.pinnedTab} ${pathname === "/machines/calendar" ? styles.pinnedTabActive : ""}`}
                >
                  <CalendarDays style={{ width: "0.95rem", height: "0.95rem", color: "#f97316" }} />
                  <span>{language === "vi" ? "Lịch Đặt Máy" : "Equip Calendar"}</span>
                </Link>

                <Link
                  href="/machines"
                  className={`${styles.pinnedTab} ${pathname === "/machines" ? styles.pinnedTabActive : ""}`}
                >
                  <Layers style={{ width: "0.95rem", height: "0.95rem", color: "#34d399" }} />
                  <span>{language === "vi" ? "Danh mục Thiết bị" : "Machine Directory"}</span>
                </Link>

                {isEquipStaff && (
                  <div style={{ position: "relative" }}>
                    <button
                      type="button"
                      onClick={() => setEquipAdminMenuOpen((v) => !v)}
                      className={`${styles.pinnedTab} ${pathname.startsWith("/admin") ? styles.pinnedTabActive : ""}`}
                      style={{ background: "transparent", border: "none", cursor: "pointer" }}
                    >
                      <Settings style={{ width: "0.95rem", height: "0.95rem", color: "#fbbf24" }} />
                      <span>{language === "vi" ? "Quản trị TB" : "Equip Admin"}</span>
                      <ChevronDown style={{ width: "0.85rem", height: "0.85rem" }} />
                    </button>
                    {equipAdminMenuOpen && (
                      <div
                        className={styles.desktopOnlyEquipDropdown}
                        onMouseLeave={() => setEquipAdminMenuOpen(false)}
                        style={{
                          position: "absolute",
                          top: "calc(100% + 6px)",
                          left: 0,
                          minWidth: "215px",
                          background: "#151928",
                          border: "1px solid rgba(255, 255, 255, 0.12)",
                          borderRadius: "12px",
                          boxShadow: "0 16px 36px rgba(0, 0, 0, 0.65)",
                          padding: "0.4rem",
                          zIndex: 999,
                          display: "flex",
                          flexDirection: "column",
                          gap: "0.2rem",
                        }}
                      >
                        {[
                          { href: "/admin/machines", label: language === "vi" ? "🏷️ Tài sản & Nhãn QR" : "🏷️ Assets & QR Labels" },
                          { href: "/admin/maintenance", label: language === "vi" ? "🛠️ Bảo trì Thiết bị" : "🛠️ Maintenance" },
                          { href: "/admin/consumables", label: language === "vi" ? "🧪 Vật tư Tiêu hao" : "🧪 Consumables" },
                          { href: "/admin/training", label: language === "vi" ? "🎓 Đào tạo Vận hành" : "🎓 Operator Training" },
                          { href: "/admin/users", label: language === "vi" ? "👥 Thành viên TB" : "👥 Equip Personnel" },
                          { href: "/admin/notifications", label: language === "vi" ? "🔔 Nhật ký Thông báo" : "🔔 Notification Logs" },
                        ].map((item) => (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setEquipAdminMenuOpen(false)}
                            style={{
                              padding: "0.5rem 0.75rem",
                              borderRadius: "8px",
                              color: pathname === item.href ? "#fb923c" : "#e2e8f0",
                              background: pathname === item.href ? "rgba(249, 115, 22, 0.14)" : "transparent",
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
              </nav>

              <div className={styles.userSection}>
                {/* Switch to Task Dashboard */}
                <a
                  href={isI4tHost ? "https://task.i4t.pro.vn/dashboard" : "/dashboard"}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.4rem",
                    background: "rgba(255, 255, 255, 0.05)",
                    border: "1px solid rgba(255, 255, 255, 0.12)",
                    borderRadius: "14px",
                    padding: "0.3rem 0.75rem",
                    color: "#cbd5e1",
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    textDecoration: "none",
                    transition: "all 0.2s ease",
                  }}
                  title={language === "vi" ? "Chuyển sang Bảng Quản lý Công việc (Task)" : "Switch to Task Management"}
                >
                  <ExternalLink style={{ width: "0.85rem", height: "0.85rem", color: "#f97316" }} />
                  <span className="hide-on-mobile">{language === "vi" ? "Bảng Task" : "Task Board"}</span>
                </a>

                {/* Language Toggle */}
                <div style={{ display: 'flex', background: 'rgba(255,255,255,0.05)', borderRadius: '20px', padding: '2px' }}>
                  <button 
                    onClick={() => setLanguage('en')}
                    data-no-intercept="true"
                    style={{
                      background: language === 'en' ? '#f97316' : 'transparent',
                      color: language === 'en' ? 'white' : '#64748b',
                      border: 'none', borderRadius: '18px', padding: '0.2rem 0.6rem', minHeight: '28px', fontSize: '0.75rem', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s'
                    }}
                  >
                    EN
                  </button>
                  <button 
                    onClick={() => setLanguage('vi')}
                    data-no-intercept="true"
                    style={{
                      background: language === 'vi' ? '#f97316' : 'transparent',
                      color: language === 'vi' ? 'white' : '#64748b',
                      border: 'none', borderRadius: '18px', padding: '0.2rem 0.6rem', minHeight: '28px', fontSize: '0.75rem', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s'
                    }}
                  >
                    VI
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleOpenQuickQr}
                  className={isNativeIos ? undefined : styles.mobileQrQuickBtn}
                  title={language === "vi" ? "Quét mã QR Thiết bị" : "Scan Equipment QR"}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "4px",
                    padding: "0.3rem 0.55rem",
                    minHeight: "32px",
                    borderRadius: "9px",
                    background: "rgba(56, 189, 248, 0.14)",
                    border: "1px solid rgba(56, 189, 248, 0.35)",
                    color: "#38bdf8",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  <QrCode size={14} />
                </button>

                {!isEmbeddedMobile && (
                <Link
                  href="/mobile-preview"
                  className="hide-on-mobile"
                  title={language === "vi" ? "Mở giả lập iOS trên PC" : "Open PC iOS Simulator"}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "0.35rem 0.65rem",
                    borderRadius: "10px",
                    background: "rgba(249, 115, 22, 0.14)",
                    border: "1px solid rgba(249, 115, 22, 0.35)",
                    color: "#fb923c",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    textDecoration: "none",
                    whiteSpace: "nowrap",
                  }}
                >
                  <Smartphone size={14} />
                  <span>{language === "vi" ? "Giả lập iOS" : "iOS Sim"}</span>
                </Link>
                )}

                <NotificationBell onSelectTask={handleSelectTaskFromNotification} />

                <div className={styles.userInfo}>
                  <span className={styles.userName}>{profile?.name || session.user.name || "User"}</span>
                  <span className={styles.userRole}>{cleanRole(roleLabel)}</span>
                </div>

                <button onClick={() => signOut({ callbackUrl: "/login" })} className={styles.logoutBtn} title={t.nav.logout}>
                  <span className={styles.logoutText}>{t.nav.logout}</span>
                  <LogOut className={styles.logoutIcon} />
                </button>
              </div>
            </>
          ) : (
            <>
              <Link href="/dashboard" className={styles.brand} title="UTT-Smart">
                <img 
                  src="/utt-logo-icon.png" 
                  alt="UTT Logo" 
                  className={styles.uttLogoImg}
                />
                <span className={styles.brandText}>UTT-Smart</span>
              </Link>
              
              {/* Dynamic & Scalable Chrome-style drag bar & Word-style category bar */}
              <nav className={styles.navLinks}>
                
                {/* 1. Pinned Draggable Tabs */}
                {pinnedTabs.map((tab, idx) => (
                  <Link
                    key={tab.id}
                    href={tab.href}
                    draggable="true"
                    onDragStart={(e) => handleDragStart(e, idx)}
                    onDragOver={(e) => handleDragOver(e, idx)}
                    onDragEnd={handleDragEnd}
                    className={`${styles.pinnedTab} ${isTabActive(tab) ? styles.pinnedTabActive : ""} ${
                      draggedIndex === idx ? styles.dragging : ""
                    }`}
                    title={language === "vi" ? "Kéo thả để sắp xếp" : "Drag to reorder"}
                  >
                    <GripVertical style={{ width: "0.8rem", height: "0.8rem", color: "#64748b", marginRight: "0.1rem", cursor: "grabbing" }} className="hide-on-mobile" />
                    <span>{tab.icon}</span>
                    <span>{getTabLabel(tab)}</span>
                  </Link>
                ))}

                {/* 2. Grouped Category Dropdowns (Word/Excel style menus) */}
                {visibleCategories.map((cat) => {
                  const unpinnedItems = getUnpinnedByCategory(cat.id);
                  if (unpinnedItems.length === 0) return null;

                  const isOpen = activeDropdown === cat.id;

                  return (
                    <div 
                      key={cat.id} 
                      className={styles.dropdown}
                      ref={(el) => { dropdownRefs.current[cat.id] = el; }}
                    >
                      <button 
                        className={styles.dropdownTrigger}
                        onClick={() => setActiveDropdown(isOpen ? null : cat.id)}
                        data-no-intercept="true"
                      >
                        <span>{cat.emoji}</span>
                        <span>{t.nav[`cat_${cat.id}` as keyof typeof t.nav] || (language === "vi" ? cat.labelVi : cat.labelEn)}</span>
                        <ChevronDown style={{ width: "0.8rem", height: "0.8rem", marginLeft: "0.1rem" }} />
                      </button>
                      <div 
                        className={`${styles.dropdownContent} ${isOpen ? styles.dropdownContentVisible : ""}`}
                      >
                        {unpinnedItems.map((tab) => (
                          <a
                            key={tab.id}
                            href={tab.href}
                            className={`${styles.dropdownItem} ${isTabActive(tab) ? styles.dropdownItemActive : ""}`}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                              <span>{tab.icon}</span>
                              <span>{getTabLabel(tab)}</span>
                            </div>
                          </a>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </nav>

              <div className={styles.userSection}>
                {/* Customizer Gear Action */}
                <button
                  onClick={() => setIsCustomizerOpen(!isCustomizerOpen)}
                  className={`${styles.customizerToggle} ${isCustomizerOpen ? styles.customizerToggleActive : ""}`}
                  title={language === "vi" ? "Tùy biến thanh tác vụ" : "Customize navigation toolbar"}
                  aria-expanded={isCustomizerOpen}
                  data-no-intercept="true"
                >
                  <SlidersHorizontal style={{ width: "1.1rem", height: "1.1rem" }} />
                </button>

                {/* Language Toggle */}
                <div style={{ display: 'flex', background: 'rgba(255,255,255,0.05)', borderRadius: '20px', padding: '2px' }}>
                  <button 
                    onClick={() => setLanguage('en')}
                    data-no-intercept="true"
                    style={{
                      background: language === 'en' ? '#f97316' : 'transparent',
                      color: language === 'en' ? 'white' : '#64748b',
                      border: 'none', borderRadius: '18px', padding: '0.2rem 0.6rem', minHeight: '28px', fontSize: '0.75rem', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s'
                    }}
                  >
                    EN
                  </button>
                  <button 
                    onClick={() => setLanguage('vi')}
                    data-no-intercept="true"
                    style={{
                      background: language === 'vi' ? '#f97316' : 'transparent',
                      color: language === 'vi' ? 'white' : '#64748b',
                      border: 'none', borderRadius: '18px', padding: '0.2rem 0.6rem', minHeight: '28px', fontSize: '0.75rem', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s'
                    }}
                  >
                    VI
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleOpenQuickQr}
                  className={isNativeIos ? undefined : styles.mobileQrQuickBtn}
                  title={language === "vi" ? "Quét mã QR Thiết bị" : "Scan Equipment QR"}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "4px",
                    padding: "0.3rem 0.55rem",
                    minHeight: "32px",
                    borderRadius: "9px",
                    background: "rgba(56, 189, 248, 0.14)",
                    border: "1px solid rgba(56, 189, 248, 0.35)",
                    color: "#38bdf8",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  <QrCode size={14} />
                </button>

                {!isEmbeddedMobile && (
                <Link
                  href="/mobile-preview"
                  className="hide-on-mobile"
                  title={language === "vi" ? "Mở giả lập iOS trên PC" : "Open PC iOS Simulator"}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "0.35rem 0.65rem",
                    borderRadius: "10px",
                    background: "rgba(249, 115, 22, 0.14)",
                    border: "1px solid rgba(249, 115, 22, 0.35)",
                    color: "#fb923c",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    textDecoration: "none",
                    whiteSpace: "nowrap",
                  }}
                >
                  <Smartphone size={14} />
                  <span>{language === "vi" ? "Giả lập iOS" : "iOS Sim"}</span>
                </Link>
                )}

                <NotificationBell onSelectTask={handleSelectTaskFromNotification} />
                
                <div className={styles.userInfo}>
                  <span className={styles.userName}>{profile?.name || session.user.name || "User"}</span>
                  <span className={styles.userRole}>{cleanRole(roleLabel)}</span>
                  {unitLabel && (
                    <span className={styles.userUnit}>
                      <CornerDownRight style={{ width: "0.7rem", height: "0.7rem", color: "var(--eq-primary)" }} />
                      {unitLabel}
                    </span>
                  )}
                </div>
                
                <button onClick={() => signOut({ callbackUrl: "/login" })} className={styles.logoutBtn} title={t.nav.logout}>
                  <span className={styles.logoutText}>{t.nav.logout}</span>
                  <LogOut className={styles.logoutIcon} />
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      {/* 3. Drag-and-drop / Pin customize panel drawer */}
      {isCustomizerOpen && (
        <div className={styles.customizerDrawer}>
          <div className={styles.customizerHeader}>
            <div>
              <h3 className={styles.customizerTitle}>
                <Settings style={{ width: "1rem", height: "1rem" }} />
                {language === "vi" ? "Cấu hình Thanh tác vụ" : "Toolbar Customizer"}
              </h3>
              <p className={styles.customizerSubtitle}>
                {language === "vi" 
                  ? "Bấm nút ghim 📌 để đưa tính năng lên thanh công cụ chính. Kéo thả trực tiếp trên thanh công cụ để sắp xếp thứ tự." 
                  : "Toggle the pin 📌 to promote features directly. Drag and drop tabs on the main navigation bar to reorder them."}
              </p>
            </div>
            <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
              <button
                type="button"
                onClick={resetToDefaultPins}
                style={{
                  background: "rgba(255,255,255,0.06)",
                  color: "#cbd5e1",
                  border: "1px solid rgba(255,255,255,0.15)",
                  borderRadius: "8px",
                  padding: "0.35rem 0.75rem",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                {language === "vi" ? "Mặc định (2 tab)" : "Default (2 tabs)"}
              </button>
              <button
                type="button"
                onClick={pinAll}
                style={{
                  background: "rgba(249, 115, 22, 0.15)",
                  color: "#f97316",
                  border: "1px solid rgba(249, 115, 22, 0.35)",
                  borderRadius: "8px",
                  padding: "0.35rem 0.75rem",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                {language === "vi" ? "Ghim tất cả" : "Pin All"}
              </button>
              <button 
                onClick={() => setIsCustomizerOpen(false)} 
                className={styles.logoutBtn}
                style={{ background: "rgba(255,255,255,0.05)", color: "#94a3b8", border: "1px solid rgba(255,255,255,0.1)" }}
              >
                {language === "vi" ? "Đóng" : "Close"}
              </button>
            </div>
          </div>
          <div className={styles.customizerGrid}>
            {availableTabs.map((tab) => {
              const isPinned = pinnedIds.includes(tab.id);
              const catObj = CATEGORIES.find((c) => c.id === tab.category);

              return (
                <div 
                  key={tab.id} 
                  className={`${styles.customizerCard} ${isPinned ? styles.customizerCardPinned : ""}`}
                >
                  <div className={styles.customizerCardInfo}>
                    <span className={styles.customizerCardIcon}>{tab.icon}</span>
                    <div>
                      <div className={styles.customizerCardLabel}>{getTabLabel(tab)}</div>
                      <div className={styles.customizerCardCategory}>
                        {catObj ? `${catObj.emoji} ${t.nav[`cat_${catObj.id}` as keyof typeof t.nav] || (language === "vi" ? catObj.labelVi : catObj.labelEn)}` : ""}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => togglePin(tab.id)}
                    className={`${styles.pinBtn} ${isPinned ? styles.pinBtnActive : ""}`}
                    title={isPinned ? (language === "vi" ? "Bỏ ghim" : "Unpin") : (language === "vi" ? "Ghim" : "Pin")}
                  >
                    <Pin style={{ width: "0.95rem", height: "0.95rem", fill: isPinned ? "#f97316" : "none" }} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Admin Translation & Impersonation Toolbar (Collapsible Floating Dock) */}
      {session?.user?.role === "Admin" && (
        adminToolbarCollapsed ? (
          <div className={styles.adminToolbarCollapsedWrapper}>
            <button
              type="button"
              onClick={() => toggleAdminToolbar(false)}
              className={styles.adminToolbarTriggerBtn}
              title={language === "vi" ? "Mở công cụ dịch và giả lập vai trò" : "Open Admin translation & impersonation tools"}
            >
              <ShieldCheck style={{ width: "1rem", height: "1rem", color: "#f97316" }} />
              <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#f8fafc" }}>
                {language === "vi" ? "Công cụ Quản trị" : "Admin Tools"}
              </span>
              {(editModeEnabled || impersonatedRole) && (
                <span className={styles.adminActiveBadge} title={editModeEnabled ? "Chế độ dịch đang bật" : "Đang giả lập vai trò"} />
              )}
              <ChevronUp style={{ width: "0.9rem", height: "0.9rem", color: "#94a3b8" }} />
            </button>
          </div>
        ) : (
          <div className={styles.adminToolbar}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
              <ShieldCheck style={{ width: "1rem", height: "1rem", color: "#f97316" }} />
              <span style={{ fontSize: "0.75rem", fontWeight: 800, color: "#f97316", letterSpacing: "0.05em", whiteSpace: "nowrap" }}>
                ADMIN TRANSLATOR:
              </span>
            </div>

            {/* Edit Mode Toggle */}
            <button
              type="button"
              onClick={() => setEditModeEnabled(!editModeEnabled)}
              style={{
                background: editModeEnabled ? "#f97316" : "rgba(255,255,255,0.06)",
                color: "white",
                border: editModeEnabled ? "1px solid #ea580c" : "1px solid rgba(255,255,255,0.15)",
                borderRadius: "20px",
                padding: "0.3rem 0.75rem",
                fontSize: "0.75rem",
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                transition: "all 0.2s",
                whiteSpace: "nowrap"
              }}
            >
              <Languages style={{ width: "0.85rem", height: "0.85rem" }} />
              {editModeEnabled 
                ? (language === "vi" ? "Chế độ Dịch: Đang Bật" : "Edit Mode: ON") 
                : (language === "vi" ? "Bật Chế Độ Dịch" : "Edit Mode: OFF")
              }
            </button>

            {/* Impersonation Selector */}
            <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", whiteSpace: "nowrap" }}>
              <span style={{ fontSize: "0.7rem", color: "#94a3b8", fontWeight: 600 }}>
                {language === "vi" ? "GIẢ LẬP:" : "VIEW AS:"}
              </span>
              <select
                value={impersonatedRole || ""}
                onChange={(e) => setImpersonatedRole(e.target.value === "" ? null : e.target.value)}
                style={{
                  background: "rgba(0,0,0,0.5)",
                  color: "white",
                  border: "1px solid rgba(255,255,255,0.15)",
                  borderRadius: "10px",
                  padding: "0.25rem 0.6rem",
                  fontSize: "0.75rem",
                  outline: "none",
                  cursor: "pointer"
                }}
              >
                <option value="" style={{ background: "#0f172a" }}>-- Mặc định (Admin) --</option>
                <option value="Leader" style={{ background: "#0f172a" }}>Leader (Trưởng đơn vị)</option>
                <option value="Lecturer" style={{ background: "#0f172a" }}>Lecturer (Giảng viên)</option>
                <option value="lead_technician" style={{ background: "#0f172a" }}>Technician (Kỹ thuật viên)</option>
                <option value="SafetyOfficer" style={{ background: "#0f172a" }}>Safety Officer (Cán bộ An toàn)</option>
                <option value="student" style={{ background: "#0f172a" }}>Student (Sinh viên)</option>
              </select>
            </div>

            {/* Hidden/Dynamic dictionary helper list */}
            <button
              type="button"
              onClick={() => {
                const confirmNav = confirm(language === "vi" ? "Bạn muốn mở trang Quản trị để quản lý toàn bộ các khóa từ vựng dạng bảng?" : "Do you want to navigate to the bulk Admin translation dashboard?");
                if (confirmNav) {
                  window.location.href = "/dashboard/admin";
                }
              }}
              style={{
                background: "transparent",
                color: "#38bdf8",
                border: "1px solid rgba(56, 189, 248, 0.3)",
                borderRadius: "20px",
                padding: "0.3rem 0.75rem",
                fontSize: "0.75rem",
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                transition: "all 0.2s",
                whiteSpace: "nowrap"
              }}
            >
              <Layers style={{ width: "0.85rem", height: "0.85rem" }} />
              {language === "vi" ? "Tất cả khóa" : "Bulk Editor"}
            </button>

            {/* Minimize button */}
            <button
              type="button"
              onClick={() => toggleAdminToolbar(true)}
              style={{
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.1)",
                borderRadius: "50%",
                width: "1.75rem",
                height: "1.75rem",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#94a3b8",
                cursor: "pointer",
                transition: "all 0.15s",
                marginLeft: "0.25rem",
                flexShrink: 0
              }}
              title={language === "vi" ? "Thu nhỏ thanh công cụ" : "Minimize toolbar"}
            >
              <X style={{ width: "0.9rem", height: "0.9rem" }} />
            </button>
          </div>
        )
      )}

      {/* Render the double-click visual translator overlay portal */}
      <VisualTranslator editModeEnabled={editModeEnabled} />

      <main className={styles.mainContent}>
        {children}
      </main>

      {selectedTask && (
        <TaskDetailsModal
          task={selectedTask}
          onClose={() => setSelectedTask(null)}
          onUpdate={(updatedTask) => {
             setSelectedTask(updatedTask);
          }}
        />
      )}

      {/* Mobile-only Bottom Sheet for Equip Admin Menu */}
      {equipAdminMenuOpen && (
        <div
          className={styles.mobileDrawerOverlay}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setEquipAdminMenuOpen(false);
            }
          }}
        >
          <div className={styles.mobileDrawer}>
            <div className={styles.mobileDrawerHeader}>
              <h3 className={styles.mobileDrawerTitle}>
                <Settings style={{ width: "1rem", height: "1rem", color: "#fbbf24", marginRight: "0.4rem" }} />
                {language === "vi" ? "Quản trị Thiết bị" : "Equipment Admin"}
              </h3>
              <button onClick={() => setEquipAdminMenuOpen(false)} className={styles.closeDrawerBtn}>
                {language === "vi" ? "Đóng" : "Close"}
              </button>
            </div>
            <div className={styles.mobileDrawerContent}>
              {[
                { href: "/admin/machines", label: language === "vi" ? "🏷️ Tài sản & Nhãn QR" : "🏷️ Assets & QR Labels" },
                { href: "/admin/maintenance", label: language === "vi" ? "🛠️ Bảo trì Thiết bị" : "🛠️ Maintenance" },
                { href: "/admin/consumables", label: language === "vi" ? "🧪 Vật tư Tiêu hao" : "🧪 Consumables" },
                { href: "/admin/training", label: language === "vi" ? "🎓 Đào tạo Vận hành" : "🎓 Operator Training" },
                { href: "/admin/users", label: language === "vi" ? "👥 Thành viên TB" : "👥 Equip Personnel" },
                { href: "/admin/notifications", label: language === "vi" ? "🔔 Nhật ký Thông báo" : "🔔 Notification Logs" },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setEquipAdminMenuOpen(false)}
                  className={`${styles.mobileDrawerItem} ${pathname === item.href ? styles.mobileDrawerItemActive : ""}`}
                >
                  <span className={styles.mobileDrawerItemLabel}>{item.label}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile-only Bottom Sheet Dropdown Overlay */}
      {activeDropdown && (
        <div 
          className={styles.mobileDrawerOverlay} 
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setActiveDropdown(null);
            }
          }}
        >
          <div className={styles.mobileDrawer} ref={mobileDrawerRef}>
            <div className={styles.mobileDrawerHeader}>
              <h3 className={styles.mobileDrawerTitle}>
                <span style={{ marginRight: "0.25rem" }}>
                  {CATEGORIES.find((c) => c.id === activeDropdown)?.emoji}
                </span>{" "}
                {(() => {
                  const cat = CATEGORIES.find((c) => c.id === activeDropdown);
                  if (!cat) return "";
                  return t.nav[`cat_${cat.id}` as keyof typeof t.nav] || (language === "vi" ? cat.labelVi : cat.labelEn);
                })()}
              </h3>
              <button onClick={() => setActiveDropdown(null)} className={styles.closeDrawerBtn}>
                {language === "vi" ? "Đóng" : "Close"}
              </button>
            </div>
            <div className={styles.mobileDrawerContent}>
              {getUnpinnedByCategory(activeDropdown).map((tab) => (
                <a
                  key={tab.id}
                  href={tab.href}
                  className={`${styles.mobileDrawerItem} ${isTabActive(tab) ? styles.mobileDrawerItemActive : ""}`}
                >
                  <span className={styles.mobileDrawerItemIcon}>{tab.icon}</span>
                  <span className={styles.mobileDrawerItemLabel}>{getTabLabel(tab)}</span>
                </a>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile-only Customizer Bottom Sheet Drawer */}
      {isCustomizerOpen && (
        <div 
          className={`${styles.mobileDrawerOverlay} ${styles.mobileCustomizerOverlay}`} 
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setIsCustomizerOpen(false);
            }
          }}
        >
          <div className={`${styles.mobileDrawer} ${styles.mobileCustomizerDrawer}`}>
            <div className={styles.mobileDrawerHeader}>
              <h3 className={styles.mobileDrawerTitle} style={{ display: "flex", alignItems: "center", gap: "0.25rem" }}>
                <Settings style={{ width: "1.1rem", height: "1.1rem", color: "#f97316" }} />
                <span>{language === "vi" ? "Cấu hình Thanh tác vụ" : "Toolbar Customizer"}</span>
              </h3>
              <div style={{ display: "flex", gap: "0.35rem", alignItems: "center" }}>
                <button
                  type="button"
                  onClick={resetToDefaultPins}
                  style={{
                    background: "rgba(255,255,255,0.06)",
                    color: "#cbd5e1",
                    border: "1px solid rgba(255,255,255,0.15)",
                    borderRadius: "6px",
                    padding: "0.25rem 0.5rem",
                    fontSize: "0.7rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {language === "vi" ? "Mặc định" : "Default"}
                </button>
                <button
                  type="button"
                  onClick={pinAll}
                  style={{
                    background: "rgba(249, 115, 22, 0.15)",
                    color: "#f97316",
                    border: "1px solid rgba(249, 115, 22, 0.35)",
                    borderRadius: "6px",
                    padding: "0.25rem 0.5rem",
                    fontSize: "0.7rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {language === "vi" ? "Ghim hết" : "Pin All"}
                </button>
                <button onClick={() => setIsCustomizerOpen(false)} className={styles.closeDrawerBtn}>
                  {language === "vi" ? "Xong" : "Done"}
                </button>
              </div>
            </div>
            <p className={styles.mobileDrawerSubtitle}>
              {language === "vi"
                ? "Bấm nút ghim 📌 để đưa tính năng lên thanh công cụ."
                : "Toggle the pin 📌 to promote features to your toolbar."}
            </p>
            <div className={styles.mobileDrawerContent} style={{ maxHeight: "60vh", overflowY: "auto", paddingBottom: "2rem" }}>
              <div className={styles.mobileCustomizerGrid}>
                {availableTabs.map((tab) => {
                  const isPinned = pinnedIds.includes(tab.id);
                  const catObj = CATEGORIES.find((c) => c.id === tab.category);

                  return (
                    <div
                      key={tab.id}
                      className={`${styles.mobileCustomizerCard} ${isPinned ? styles.mobileCustomizerCardPinned : ""}`}
                    >
                      <div className={styles.mobileCustomizerCardInfo}>
                        <span className={styles.mobileCustomizerCardIcon}>{tab.icon}</span>
                        <div>
                          <div className={styles.mobileCustomizerCardLabel}>{getTabLabel(tab)}</div>
                          <div className={styles.mobileCustomizerCardCategory}>
                            {catObj ? `${catObj.emoji} ${t.nav[`cat_${catObj.id}` as keyof typeof t.nav] || (language === "vi" ? catObj.labelVi : catObj.labelEn)}` : ""}
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={() => togglePin(tab.id)}
                        className={`${styles.mobilePinBtn} ${isPinned ? styles.mobilePinBtnActive : ""}`}
                        title={isPinned ? (language === "vi" ? "Bỏ ghim" : "Unpin") : (language === "vi" ? "Ghim" : "Pin")}
                      >
                        <Pin style={{ width: "1rem", height: "1rem", fill: isPinned ? "#f97316" : "none" }} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
