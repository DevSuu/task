import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { decode } from "next-auth/jwt";

const {
  findUniqueMock,
  compareMock,
  getServerSessionMock,
  requireRoleMock,
  getDashboardDataMock,
} = vi.hoisted(() => ({
  findUniqueMock: vi.fn(),
  compareMock: vi.fn(),
  getServerSessionMock: vi.fn(),
  requireRoleMock: vi.fn(),
  getDashboardDataMock: vi.fn(),
}));

vi.mock("next-auth/next", () => ({
  getServerSession: getServerSessionMock,
}));

vi.mock("@/lib/auth", () => ({
  authOptions: {},
}));

vi.mock("@/lib/security/csrf", () => ({
  verifyCsrf: vi.fn(() => null),
}));

vi.mock("@/lib/repository", () => ({
  getDashboardData: getDashboardDataMock,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: findUniqueMock,
    },
  },
}));

vi.mock("bcryptjs", () => ({
  default: {
    compare: compareMock,
  },
}));

vi.mock("@/lib/auth/session", () => {
  class MockAuthError extends Error {
    constructor(message: string, public status: number) {
      super(message);
    }
  }
  return {
    AuthError: MockAuthError,
    requireCurrentUser: vi.fn(),
    requireRole: requireRoleMock,
  };
});

vi.mock("@/lib/api/response", () => ({
  publicError: (message: string, status = 400) =>
    NextResponse.json({ error: message }, { status }),
  internalError: () =>
    NextResponse.json({ error: "Internal server error." }, { status: 500 }),
}));

import { GET as ADMIN_EQUIP_GET } from "./admin-equipment/route";
import { AuthError as MockedAuthError } from "@/lib/auth/session";

vi.mock("@/lib/security/rate-limit", () => ({
  rateLimit: vi.fn(() => null),
}));

import { POST } from "./auth/login/route";
import { POST as FROM_WEB_POST } from "./auth/from-web-session/route";

describe("POST /api/mobile/auth/login", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXTAUTH_SECRET = "test-mobile-secret-key-32-chars-min";
  });

  it("returns NextAuth-compatible JWT and user profile for valid credentials", async () => {
    findUniqueMock.mockResolvedValue({
      id: "user-123",
      name: "Giảng viên A",
      email: "gva@utt.edu.vn",
      password: "$2b$10$hashedpassword",
      role: "Employee",
      pvcRole: null,
      equipHubRole: "lecturer",
      department: "Khoa Công trình",
      orgUnitId: "org-1",
      disabled: false,
      orgUnit: { name: "BM Đường Bộ", level: 3 },
      managedUnits: [],
      leaderships: [],
    });
    compareMock.mockResolvedValue(true);

    const request = new Request("http://localhost:3000/api/mobile/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "GVA@UTT.EDU.VN", password: "secret-password" }),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.token).toBeTypeOf("string");
    expect(body.user.email).toBe("gva@utt.edu.vn");
    expect(body.user.department).toBe("BM Đường Bộ");

    const decoded = await decode({
      token: body.token,
      secret: process.env.NEXTAUTH_SECRET!,
    });
    expect(decoded?.id).toBe("user-123");
    expect(decoded?.email).toBe("gva@utt.edu.vn");
  });

  it("returns 401 when password is incorrect", async () => {
    findUniqueMock.mockResolvedValue({
      id: "user-123",
      name: "Giảng viên A",
      email: "gva@utt.edu.vn",
      password: "$2b$10$hashedpassword",
      role: "Employee",
      pvcRole: null,
      equipHubRole: null,
      department: null,
      orgUnitId: null,
      disabled: false,
      orgUnit: null,
      managedUnits: [],
      leaderships: [],
    });
    compareMock.mockResolvedValue(false);

    const request = new Request("http://localhost:3000/api/mobile/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "gva@utt.edu.vn", password: "wrong" }),
    });

    const response = await POST(request);
    expect(response.status).toBe(401);
  });

  it("returns 403 when account is disabled", async () => {
    findUniqueMock.mockResolvedValue({
      id: "user-disabled",
      name: "Locked User",
      email: "locked@utt.edu.vn",
      password: "$2b$10$hashedpassword",
      role: "Employee",
      pvcRole: null,
      equipHubRole: null,
      department: null,
      orgUnitId: null,
      disabled: true,
      orgUnit: null,
      managedUnits: [],
      leaderships: [],
    });

    const request = new Request("http://localhost:3000/api/mobile/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "locked@utt.edu.vn", password: "secret" }),
    });

    const response = await POST(request);
    expect(response.status).toBe(403);
  });
});

describe("POST /api/mobile/auth/from-web-session", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXTAUTH_SECRET = "test-mobile-secret-key-32-chars-min";
  });

  it("returns 401 when no browser web session is present", async () => {
    getServerSessionMock.mockResolvedValue(null);

    const request = new Request("http://localhost:3000/api/mobile/auth/from-web-session", {
      method: "POST",
    });

    const response = await FROM_WEB_POST(request);
    expect(response.status).toBe(401);
  });

  it("exchanges active web session for a mobile Bearer JWT", async () => {
    getServerSessionMock.mockResolvedValue({
      user: { email: "GVA@UTT.EDU.VN" },
    });
    findUniqueMock.mockResolvedValue({
      id: "user-123",
      name: "Giảng viên A",
      email: "gva@utt.edu.vn",
      role: "Employee",
      pvcRole: null,
      equipHubRole: "lecturer",
      department: "Khoa Công trình",
      orgUnitId: "org-1",
      disabled: false,
      orgUnit: { name: "BM Đường Bộ", level: 3 },
      managedUnits: [],
      leaderships: [],
    });

    const request = new Request("http://localhost:3000/api/mobile/auth/from-web-session", {
      method: "POST",
    });

    const response = await FROM_WEB_POST(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.token).toBeTypeOf("string");
    expect(body.user.email).toBe("gva@utt.edu.vn");
    expect(body.user.department).toBe("BM Đường Bộ");

    const decoded = await decode({
      token: body.token,
      secret: process.env.NEXTAUTH_SECRET!,
    });
    expect(decoded?.id).toBe("user-123");
    expect(decoded?.email).toBe("gva@utt.edu.vn");
  });
});

describe("GET /api/mobile/admin-equipment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 when caller lacks admin/staff role", async () => {
    requireRoleMock.mockRejectedValue(new MockedAuthError("Insufficient permissions.", 403));

    const request = new Request("http://localhost:3000/api/mobile/admin-equipment");
    const response = await ADMIN_EQUIP_GET(request);

    expect(response.status).toBe(403);
  });

  it("returns complete admin equipment inventory for authorized staff", async () => {
    requireRoleMock.mockResolvedValue({ id: "tech-1", role: "lead_technician" });
    getDashboardDataMock.mockResolvedValue({
      machines: [{ id: "m1", name: "CNC 5-Axis" }],
      orgUnits: [{ id: "org-1", name: "BM Co Khi" }],
      profiles: [{ id: "u1", fullName: "Nguyen Van A", role: "lecturer" }],
      trainingRecords: [{ id: "tr-1", userId: "u1", machineId: "m1" }],
      consumables: [{ id: "c-1", name: "Dao phay", stockLevel: 5 }],
      notifications: [{ id: "n-1", message: "Alert" }],
      notificationPreferences: [{ userId: "u1", emailEnabled: true }],
    });

    const request = new Request("http://localhost:3000/api/mobile/admin-equipment");
    const response = await ADMIN_EQUIP_GET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.machines).toHaveLength(1);
    expect(body.trainingRecords).toHaveLength(1);
    expect(body.consumables).toHaveLength(1);
    expect(body.profiles).toHaveLength(1);
  });
});
