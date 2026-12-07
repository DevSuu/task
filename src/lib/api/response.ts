import { NextResponse } from "next/server";

export function publicError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export function internalError() {
  return NextResponse.json({ error: "Internal server error." }, { status: 500 });
}

export function getPublicBaseUrl(request: Request): string {
  // 1. Try to read from environment variables first (especially NEXTAUTH_URL)
  const envUrl = process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL;
  const normalizedEnv = envUrl ? envUrl.replace(/\/+$/, "") : "";
  
  // 2. Read headers
  const hostHeader = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const protoHeader = request.headers.get("x-forwarded-proto") || "https";
  
  // If the host header contains "localhost", "127.0.0.1", "host.docker.internal", or internal service name
  // but we have a valid secure envUrl, prefer the envUrl.
  if (hostHeader && (
    hostHeader.includes("localhost") || 
    hostHeader.includes("127.0.0.1") || 
    hostHeader.includes("host.docker.internal") || 
    hostHeader.includes("app:")
  )) {
    if (normalizedEnv && normalizedEnv.startsWith("https")) {
      return normalizedEnv;
    }
  }
  
  // Fallback to headers if present
  if (hostHeader) {
    return `${protoHeader}://${hostHeader}`.replace(/\/+$/, "");
  }
  
  // Fallback to envUrl or default
  return normalizedEnv || "https://task.i4t.pro.vn";
}
