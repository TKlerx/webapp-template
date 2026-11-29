import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/http";
import type { Prisma } from "../../../generated/prisma/client";
import {
  NotificationEventType,
  NotificationStatus,
  Role,
} from "../../../generated/prisma/enums";

const SUPPORTED_NOTIFICATION_EVENT_TYPES = [
  NotificationEventType.USER_CREATED,
  NotificationEventType.ROLE_CHANGED,
  NotificationEventType.USER_STATUS_CHANGED,
  NotificationEventType.SCOPE_ASSIGNMENT_CHANGED,
] as const;

const NOTIFICATION_PAGE_SIZE = 50;
const MAILBOX_AUTHENTICATION_FAILURE = "Mailbox authentication failed.";
const MAX_NOTIFICATION_PAGE =
  1 + Math.floor(0x7fff_ffff / NOTIFICATION_PAGE_SIZE);

export type NotificationLogFilters = {
  eventType?: NotificationEventType | null;
  status?: NotificationStatus | null;
  notificationId?: string | null;
  scopeIds?: string[];
};

export type RecipientRules = {
  notifyAffectedUser: boolean;
  notifyActingAdmin: boolean;
  recipientRoles: Role[];
};

export function getSupportedNotificationEventTypes() {
  return [...SUPPORTED_NOTIFICATION_EVENT_TYPES];
}

export async function hasMailboxAuthenticationFailure() {
  const latest = await prisma.backgroundJob.findFirst({
    where: {
      OR: [
        {
          jobType: "notification_delivery",
          status: "COMPLETED",
          result: { contains: '"providerStatus": "accepted"' },
        },
        {
          jobType: { in: ["notification_delivery", "inbound_mail_poll"] },
          status: "FAILED",
          error: MAILBOX_AUTHENTICATION_FAILURE,
        },
      ],
    },
    orderBy: [{ finishedAt: "desc" }, { id: "desc" }],
    select: { status: true },
  });
  return latest?.status === "FAILED";
}

export function parseNotificationEventType(value: string | null) {
  if (!value) {
    return { eventType: null };
  }

  if (
    !Object.values(NotificationEventType).includes(
      value as NotificationEventType,
    )
  ) {
    return { error: jsonError("Invalid notification event type", 400) };
  }

  return { eventType: value as NotificationEventType };
}

export function parseNotificationStatus(value: string | null) {
  if (!value) {
    return { status: null };
  }

  if (
    !Object.values(NotificationStatus).includes(value as NotificationStatus)
  ) {
    return { error: jsonError("Invalid notification status", 400) };
  }

  return { status: value as NotificationStatus };
}

export function parseNotificationPage(values: string[]) {
  if (values.length === 0) return { page: null };
  const value = values[0];
  const page = Number(value);
  if (
    values.length !== 1 ||
    !/^\d+$/.test(value) ||
    page < 1 ||
    page > MAX_NOTIFICATION_PAGE
  ) {
    return { error: jsonError("Invalid notification page", 400) };
  }
  return { page };
}

export async function ensureNotificationTypeConfigurations() {
  const delegate = prisma.notificationTypeConfiguration;
  for (const eventType of SUPPORTED_NOTIFICATION_EVENT_TYPES) {
    await delegate.upsert({
      where: { eventType },
      update: {},
      create: {
        eventType,
        enabled: true,
      },
    });
  }
}

export async function listNotificationTypeConfigurations() {
  await ensureNotificationTypeConfigurations();
  const delegate = prisma.notificationTypeConfiguration;

  const configs = await delegate.findMany({
    orderBy: {
      eventType: "asc",
    },
  });

  return configs.filter((config) =>
    SUPPORTED_NOTIFICATION_EVENT_TYPES.includes(
      config.eventType as (typeof SUPPORTED_NOTIFICATION_EVENT_TYPES)[number],
    ),
  );
}

export async function getNotificationTypeConfiguration(
  eventType: NotificationEventType,
  db: Pick<Prisma.TransactionClient, "notificationTypeConfiguration"> = prisma,
) {
  const config = await db.notificationTypeConfiguration.findUnique({
    where: { eventType },
  });

  return {
    enabled: config?.enabled ?? true,
    notifyAffectedUser: config?.notifyAffectedUser ?? true,
    notifyActingAdmin: config?.notifyActingAdmin ?? false,
    recipientRoles: config?.recipientRoles ?? [Role.PLATFORM_ADMIN],
  };
}

export async function updateNotificationTypeConfiguration(
  eventType: NotificationEventType,
  actorId: string,
  patch: Partial<RecipientRules & { enabled: boolean }>,
) {
  if (
    !SUPPORTED_NOTIFICATION_EVENT_TYPES.includes(
      eventType as (typeof SUPPORTED_NOTIFICATION_EVENT_TYPES)[number],
    )
  ) {
    return {
      error: jsonError("Notification event type is not configurable", 400),
    };
  }

  const config = await prisma.notificationTypeConfiguration.upsert({
    where: { eventType },
    update: {
      ...patch,
      updatedByUserId: actorId,
    },
    create: {
      eventType,
      ...patch,
      updatedByUserId: actorId,
    },
  });

  return { config };
}

function notificationLogWhere(filters: NotificationLogFilters) {
  return {
    ...(filters.notificationId ? { id: filters.notificationId } : {}),
    status: filters.status ?? undefined,
    event:
      filters.eventType || filters.scopeIds
        ? {
            ...(filters.eventType ? { eventType: filters.eventType } : {}),
            ...(filters.scopeIds
              ? { scopeIds: { hasSome: filters.scopeIds } }
              : {}),
          }
        : undefined,
  };
}

const includeEvent = { event: true } as const;

function notificationLogRow(
  notification: Prisma.NotificationGetPayload<{ include: typeof includeEvent }>,
  scoped: boolean,
) {
  return {
    id: notification.id,
    eventId: notification.eventId,
    eventType: notification.event.eventType,
    recipientEmail:
      scoped &&
      (!notification.recipientUserId ||
        notification.recipientUserId !== notification.event.affectedUserId)
        ? ""
        : notification.recipientEmail,
    locale: notification.locale,
    subject: notification.subject,
    status: notification.status,
    retryCount: notification.retryCount,
    providerMessageId: scoped ? null : notification.providerMessageId,
    lastError: scoped ? null : notification.lastError,
    sentAt: notification.sentAt,
    createdAt: notification.createdAt,
    updatedAt: notification.updatedAt,
  };
}

export async function listNotificationLog(
  filters: NotificationLogFilters = {},
) {
  const notifications = await prisma.notification.findMany({
    where: notificationLogWhere(filters),
    include: includeEvent,
    orderBy: { createdAt: "desc" },
    take: NOTIFICATION_PAGE_SIZE,
  });
  return notifications.map((notification) =>
    notificationLogRow(notification, filters.scopeIds !== undefined),
  );
}

export async function listNotificationLogPage(
  page: number,
  filters: NotificationLogFilters = {},
) {
  const where = notificationLogWhere(filters);
  const skip = (page - 1) * NOTIFICATION_PAGE_SIZE;
  return prisma.$transaction(
    async (db) => {
      const total = await db.notification.count({ where });
      const rows =
        skip < total
          ? await db.notification.findMany({
              where,
              include: includeEvent,
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              skip,
              take: NOTIFICATION_PAGE_SIZE,
            })
          : [];
      return {
        notifications: rows.map((notification) =>
          notificationLogRow(notification, filters.scopeIds !== undefined),
        ),
        page,
        limit: NOTIFICATION_PAGE_SIZE,
        total,
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}
