import { ensureServerTimezone } from "@/lib/timezone";

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
      ensureServerTimezone();
      const { initCronJobs } = await import('@/services/dailyCron');
      initCronJobs();
  }
}
