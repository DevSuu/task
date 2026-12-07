import { headers } from "next/headers";
import type { OrgUnit, UserRole } from "@/lib/types";

export type UniversityIdentity = {
  userId?: string;
  externalAuthId?: string;
  email?: string;
  role?: UserRole;
  orgUnitExternalId?: string;
  advisorExternalAuthId?: string;
};

export interface IdentityProviderAdapter {
  getCurrentIdentity(request?: Request): Promise<UniversityIdentity | null>;
}

export interface OrgUnitAdapter {
  syncOrgUnits(): Promise<OrgUnit[]>;
}

export class TrustedHeaderIdentityProviderAdapter implements IdentityProviderAdapter {
  async getCurrentIdentity(request?: Request): Promise<UniversityIdentity | null> {
    const requestHeaders = request?.headers ?? (await headers());
    const email = requestHeaders.get("x-university-email") ?? undefined;
    const userId = requestHeaders.get("x-university-user-id") ?? undefined;
    const externalAuthId = requestHeaders.get("x-university-external-auth-id") ?? userId;
    const role = requestHeaders.get("x-university-role") as UserRole | null;
    const orgUnitExternalId = requestHeaders.get("x-university-org-unit-id") ?? undefined;
    const advisorExternalAuthId = requestHeaders.get("x-university-advisor-id") ?? undefined;

    if (!email && !userId && !externalAuthId) {
      return null;
    }

    return {
      userId,
      externalAuthId,
      email,
      role: role ?? undefined,
      orgUnitExternalId,
      advisorExternalAuthId,
    };
  }
}

export class DisabledOrgUnitAdapter implements OrgUnitAdapter {
  async syncOrgUnits() {
    return [];
  }
}

export function getIdentityProviderAdapter(): IdentityProviderAdapter | null {
  if (process.env.AUTH_ADAPTER !== "university" || process.env.TRUSTED_IDENTITY_HEADERS !== "true") {
    return null;
  }

  return new TrustedHeaderIdentityProviderAdapter();
}

export function getOrgUnitAdapter(): OrgUnitAdapter {
  return new DisabledOrgUnitAdapter();
}
