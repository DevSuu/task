import NextAuth, { DefaultSession } from "next-auth"

declare module "next-auth" {
  interface Session {
    user: {
      id: string
      role: string
      pvcRole?: string | null
      orgUnitLevel?: number | null
      managesPvcApprovalUnit?: boolean
    } & DefaultSession["user"]
    googleCalendarConnected?: boolean
  }

  interface User {
    role: string
    pvcRole?: string | null
    orgUnitLevel?: number | null
    managesPvcApprovalUnit?: boolean
  }
}
