import webPush, { PushSubscription } from 'web-push';
import { prisma } from '@/lib/prisma';

// Load VAPID keys from environment variables
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:admin@taskflow.dev';

if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
  console.warn('VAPID keys are not set – push notifications will not work');
}

const VAPID_CONFIGURED = Boolean(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);
if (VAPID_CONFIGURED) {
  webPush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

type Payload = {
  title: string;
  body: string;
  url?: string;
  icon?: string;
  tag?: string;
  unreadCount?: number;
};

export async function sendPushToUser(userId: string, payload: Payload): Promise<void> {
  if (!VAPID_CONFIGURED) {
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { pushEnabled: true }
  });
  if (user && !user.pushEnabled) {
    return;
  }

  const subs = await prisma.pushSubscription.findMany({ where: { userId } });
  const unreadCount = await prisma.notification.count({
    where: {
      userId,
      isRead: false,
    },
  });
  const notification = JSON.stringify({
    ...payload,
    unreadCount,
  });
  await Promise.all(
    subs.map(async (sub) => {
      try {
        const pushConfig = {
          endpoint: sub.endpoint,
          keys: {
            auth: sub.auth,
            p256dh: sub.p256dh
          }
        };
        await webPush.sendNotification(pushConfig as any, notification);
      } catch (err: any) {
        // If the endpoint is gone or no longer authorized, clean it up.
        if ([400, 403, 404, 410].includes(err.statusCode)) {
          await prisma.pushSubscription.deleteMany({ where: { id: sub.id } });
        } else {
          console.error('Failed to send push for subscription', sub.id, err);
        }
      }
    })
  );
}
