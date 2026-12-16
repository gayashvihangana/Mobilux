import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { formatDateTime } from "@/lib/utils";
import {
  NotificationsBell,
  type NotificationItem,
} from "@/components/notifications-bell";

// The admin layout shows the bell twice (sidebar and phone top bar); cache()
// makes that one pair of queries per request instead of two.
const loadNotifications = cache((userId: string) =>
  Promise.all([
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.notification.count({ where: { userId, read: false } }),
  ]),
);

// Server wrapper: fetches the user's latest notifications for the bell.
export async function Notifications({ userId }: { userId: string }) {
  const [latest, unreadCount] = await loadNotifications(userId);

  const items: NotificationItem[] = latest.map((n) => ({
    id: n.id,
    title: n.title,
    body: n.body,
    href: n.href,
    read: n.read,
    createdAt: formatDateTime(n.createdAt),
  }));

  return <NotificationsBell items={items} unreadCount={unreadCount} />;
}
