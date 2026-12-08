import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { decode } from "next-auth/jwt";

const { findUniqueMock, compareMock, getServerSessionMock } = vi.hoisted(() => ({
  findUniqueMock: vi.fn(),
  compareMock: vi.fn(),
  getServerSessionMock: vi.fn(),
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

vi.mock("@/lib/auth/session", () => ({
  AuthError: class AuthError extends Error {
    constructor(message: string, public status: number) {
      super(message);
    }
  },
  requireCurrentUser: vi.fn(),
}));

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
