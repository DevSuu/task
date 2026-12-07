import type { ReactNode } from "react";

export async function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="eq-main">
      {children}
    </div>
  );
}

