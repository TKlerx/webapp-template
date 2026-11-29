import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  renderNotificationTemplate,
  type NotificationTemplateAudience,
  type NotificationTemplateKind,
} from "@/lib/mail/templates/notifications";
import {
  appendNotificationReferenceHtml,
  appendNotificationReferenceText,
} from "@/services/notifications/inbound";
import {
  getNotificationTypeConfiguration,
  type RecipientRules,
} from "@/services/notifications/admin";
import { safeQueueTeamsMessages } from "@/services/teams/service";
import type { Prisma } from "../../../generated/prisma/client";
import {
  AuditAction,
  NotificationEventType,
  Role,
  UserStatus,
} from "../../../generated/prisma/enums";

const NOTIFICATION_JOB_TYPE = "notification_delivery";
const notificationLogger = logger.child({ component: "notifications" });

type NotificationUser = {
  id: string;
  email: string;
  name: string;
  locale?: string | null;
  role: Role;
  status: UserStatus;
};

type QueueNotificationContext = {
  actorId: string | null;
  eventType: NotificationEventType;
  affectedUserId?: string;
  payload: Record<string, unknown>;
  recipients: NotificationRecipient[];
  templateKind: NotificationTemplateKind;
  user: NotificationUser;
  previousRole?: Role;
  nextRole?: Role;
  previousStatus?: UserStatus;
  nextStatus?: UserStatus;
  scopeIds?: string[];
  deliveryGroupId?: string;
  scopeChange?: { name: string; assigned: boolean };
};

type NotificationRecipient = {
  audience: NotificationTemplateAudience;
  email: string;
  name: string;
  locale?: string | null;
  userId?: string | null;
};

type NotificationJobPayload = {
  notificationId: string;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  bodyText: string;
  bodyHtml?: string | null;
};

export async function safeQueueUserCreatedNotifications(input: {
  actorId: string | null;
  user: NotificationUser;
}) {
  try {
    await queueUserCreatedNotifications(input);
  } catch (error) {
    notificationLogger.error("notifications.queue_user_created_failed", {
      error,
      actorId: input.actorId,
      affectedUserId: input.user.id,
      eventType: NotificationEventType.USER_CREATED,
    });
  }
}

export async function safeQueueRoleChangedNotifications(input: {
  actorId: string;
  user: NotificationUser;
  previousRole: Role;
  nextRole: Role;
  deliveryGroupId?: string;
}) {
  try {
    await queueRoleChangedNotifications(input);
  } catch (error) {
    notificationLogger.error("notifications.queue_role_changed_failed", {
      error,
      actorId: input.actorId,
      affectedUserId: input.user.id,
      eventType: NotificationEventType.ROLE_CHANGED,
      previousRole: input.previousRole,
      nextRole: input.nextRole,
    });
  }
}

export async function safeQueueUserStatusChangedNotifications(input: {
  actorId: string;
  user: NotificationUser;
  previousStatus: UserStatus;
  nextStatus: UserStatus;
  deliveryGroupId?: string;
}) {
  try {
    await queueUserStatusChangedNotifications(input);
  } catch (error) {
    notificationLogger.error("notifications.queue_status_changed_failed", {
      error,
      actorId: input.actorId,
      affectedUserId: input.user.id,
      eventType: NotificationEventType.USER_STATUS_CHANGED,
      previousStatus: input.previousStatus,
      nextStatus: input.nextStatus,
    });
  }
}

export async function queueUserCreatedNotifications(input: {
  actorId: string | null;
  user: NotificationUser;
}) {
  await queueNotifications({
    actorId: input.actorId,
    eventType: NotificationEventType.USER_CREATED,
    deliveryGroupId:
      input.actorId === null ? `sso-user-created:${input.user.id}` : undefined,
    affectedUserId: input.user.id,
    payload: {
      userId: input.user.id,
      email: input.user.email,
      role: input.user.role,
      status: input.user.status,
    },
    templateKind: "USER_CREATED",
    user: input.user,
  });
}

export async function queueRoleChangedNotifications(input: {
  actorId: string;
  user: NotificationUser;
  previousRole: Role;
  nextRole: Role;
  deliveryGroupId?: string;
}) {
  await queueNotifications({
    actorId: input.actorId,
    eventType: NotificationEventType.ROLE_CHANGED,
    deliveryGroupId: input.deliveryGroupId,
    affectedUserId: input.user.id,
    payload: {
      userId: input.user.id,
      email: input.user.email,
      previousRole: input.previousRole,
      nextRole: input.nextRole,
    },
    templateKind: "ROLE_CHANGED",
    user: input.user,
    previousRole: input.previousRole,
    nextRole: input.nextRole,
  });
}

export async function queueUserStatusChangedNotifications(input: {
  actorId: string;
  user: NotificationUser;
  previousStatus: UserStatus;
  nextStatus: UserStatus;
  deliveryGroupId?: string;
}) {
  await queueNotifications({
    actorId: input.actorId,
    eventType: NotificationEventType.USER_STATUS_CHANGED,
    deliveryGroupId: input.deliveryGroupId,
    affectedUserId: input.user.id,
    payload: {
      userId: input.user.id,
      email: input.user.email,
      previousStatus: input.previousStatus,
      nextStatus: input.nextStatus,
    },
    templateKind: "USER_STATUS_CHANGED",
    user: input.user,
    previousStatus: input.previousStatus,
    nextStatus: input.nextStatus,
  });
}

async function queueNotifications(
  input: Omit<QueueNotificationContext, "recipients">,
) {
  const config = await getNotificationTypeConfiguration(input.eventType);
  const recipients = config.enabled
    ? await buildRecipients(input.actorId, input.user, config)
    : [];
  const eventId =
    recipients.length > 0
      ? await prisma.$transaction((tx) =>
          queueEmailNotifications(tx, { ...input, recipients }),
        )
      : undefined;
  if (eventId === null) return;
  await safeQueueTeamsMessages({
    actorId: input.actorId,
    eventType: input.eventType,
    eventId,
    payload: input.payload,
  });
}

export async function setNotificationScopeAssignment(input: {
  actorId: string;
  userId: string;
  scopeId: string;
  assigned: boolean;
}) {
  return prisma.$transaction(async (tx) => {
    const { actorId, userId, scopeId, assigned } = input;
    const user = await tx.user.findUnique({ where: { id: userId } });
    const scope = await tx.scope.findUnique({ where: { id: scopeId } });
    if (!user || !scope) return null;

    const assignment = { userId, scopeId };
    const { count } = assigned
      ? await tx.userScopeAssignment.createMany({
          data: assignment,
          skipDuplicates: true,
        })
      : await tx.userScopeAssignment.deleteMany({ where: assignment });
    if (!count) return { changed: false };

    const details = JSON.stringify({ assigned });
    await tx.auditEntry.create({
      data: {
        action: AuditAction.SCOPE_ASSIGNMENT_CHANGED,
        entityType: "User",
        entityId: userId,
        actorId,
        scopeId,
        details,
      },
    });
    const eventType = NotificationEventType.SCOPE_ASSIGNMENT_CHANGED;
    const config = await getNotificationTypeConfiguration(eventType, tx);
    if (config.enabled) {
      const recipients = await buildRecipients(actorId, user, config, tx);
      if (recipients.length > 0) {
        await queueEmailNotifications(tx, {
          actorId,
          eventType,
          affectedUserId: userId,
          payload: { userId, scopeId, assigned },
          recipients,
          templateKind: eventType,
          user,
          scopeIds: [scopeId],
          scopeChange: { name: scope.name, assigned },
        });
      }
    }
    return { changed: true };
  });
}

async function queueEmailNotifications(
  tx: Prisma.TransactionClient,
  input: QueueNotificationContext,
) {
  const scopes =
    input.scopeIds ??
    (
      await tx.userScopeAssignment.findMany({
        where: { userId: input.user.id },
        select: { scopeId: true },
      })
    )?.map(({ scopeId }) => scopeId) ??
    [];
  const event = await tx.notificationEvent.create({
    data: {
      eventType: input.eventType,
      actorId: input.actorId,
      affectedUserId: input.affectedUserId ?? null,
      scopeIds: scopes,
      payload: JSON.stringify(input.payload),
    },
  });

  let queued = 0;
  for (const recipient of input.recipients) {
    const rendered = renderNotificationTemplate({
      audience: recipient.audience,
      kind: input.templateKind,
      locale: recipient.locale,
      userName: input.user.name,
      userEmail: input.user.email,
      role: input.user.role,
      status: input.user.status,
      previousRole: input.previousRole,
      nextRole: input.nextRole,
      previousStatus: input.previousStatus,
      nextStatus: input.nextStatus,
      scopeChange: input.scopeChange,
    });

    const data = {
      eventId: event.id,
      recipientEmail: recipient.email,
      recipientUserId: recipient.userId ?? null,
      locale: normalizeLocale(recipient.locale),
      subject: rendered.subject,
      bodyText: rendered.bodyText,
      bodyHtml: rendered.bodyHtml,
    };
    const notification = input.deliveryGroupId
      ? (
          await tx.notification.createManyAndReturn({
            data: { ...data, deliveryGroupId: input.deliveryGroupId },
            skipDuplicates: true,
          })
        )[0]
      : await tx.notification.create({ data });
    if (!notification) continue;
    queued++;

    const bodyText = appendNotificationReferenceText(
      rendered.bodyText,
      notification.id,
    );
    const bodyHtml = appendNotificationReferenceHtml(
      rendered.bodyHtml,
      notification.id,
    );

    await tx.notification.update({
      where: { id: notification.id },
      data: {
        bodyText,
        bodyHtml,
      },
    });

    const jobPayload: NotificationJobPayload = {
      notificationId: notification.id,
      recipientEmail: recipient.email,
      recipientName: recipient.name,
      subject: rendered.subject,
      bodyText,
      bodyHtml,
    };

    await tx.backgroundJob.create({
      data: {
        jobType: NOTIFICATION_JOB_TYPE,
        payload: JSON.stringify(jobPayload),
        createdByUserId: input.actorId,
      },
    });
  }
  if (!queued) {
    await tx.notificationEvent.delete({ where: { id: event.id } });
    return null;
  }
  return event.id;
}

async function buildRecipients(
  actorId: string | null,
  user: NotificationUser,
  rules: RecipientRules,
  db: Pick<Prisma.TransactionClient, "user"> = prisma,
) {
  const recipients: NotificationRecipient[] = [];

  const userEmail = normalizeEmail(user.email);
  if (rules.notifyAffectedUser && userEmail) {
    recipients.push({
      audience: "affected_user",
      email: userEmail,
      name: user.name,
      locale: user.locale,
      userId: user.id,
    });
  } else if (rules.notifyAffectedUser) {
    notificationLogger.warn("notifications.recipient_missing_address", {
      affectedUserId: user.id,
    });
  }

  const actor =
    rules.notifyActingAdmin && actorId
      ? await db.user.findUnique({ where: { id: actorId } })
      : null;
  const roleUsers = rules.recipientRoles.length
    ? await db.user.findMany({
        where: {
          role:
            rules.recipientRoles.length === 1
              ? rules.recipientRoles[0]
              : { in: rules.recipientRoles },
          status: UserStatus.ACTIVE,
        },
        orderBy: { createdAt: "asc" },
      })
    : [];

  for (const admin of actor ? [actor, ...roleUsers] : roleUsers) {
    if (admin.id === actorId && !rules.notifyActingAdmin) {
      continue;
    }

    const adminEmail = normalizeEmail(admin.email);
    if (!adminEmail) {
      continue;
    }

    recipients.push({
      audience: "platform_admin",
      email: adminEmail,
      name: admin.name,
      locale: admin.locale,
      userId: admin.id,
    });
  }

  return dedupeRecipients(recipients);
}

function dedupeRecipients(recipients: NotificationRecipient[]) {
  const seen = new Set<string>();
  return recipients.filter((recipient) => {
    const key = recipient.email.toLowerCase();
    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

function normalizeEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  return normalized || null;
}

function normalizeLocale(locale?: string | null) {
  const value = locale?.trim().toLowerCase();
  if (!value) {
    return "en";
  }

  return value.split("-")[0] || "en";
}
