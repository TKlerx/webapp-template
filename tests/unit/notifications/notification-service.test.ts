import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock } from "@/lib/__mocks__/db";
import { renderNotificationTemplate } from "@/lib/mail/templates/notifications";
import { Role, UserStatus } from "../../../generated/prisma/enums";

vi.mock("@/lib/db", () => ({
  prisma: prismaMock,
}));

const { safeQueueTeamsMessages } = vi.hoisted(() => ({
  safeQueueTeamsMessages: vi.fn(),
}));

vi.mock("@/services/teams/service", () => ({
  safeQueueTeamsMessages,
}));

import {
  queueRoleChangedNotifications,
  queueUserCreatedNotifications,
  safeQueueUserCreatedNotifications,
} from "@/services/notifications/service";

describe("notification service", () => {
  beforeEach(() => {
    prismaMock.$transaction.mockImplementation(async (callback) =>
      callback(prismaMock),
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("queues user-created notifications for the affected user and active admins", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      {
        id: "admin-2",
        email: "admin@example.com",
        name: "Admin Two",
        locale: "de",
        role: Role.PLATFORM_ADMIN,
        status: UserStatus.ACTIVE,
        createdAt: new Date("2026-04-19T10:00:00Z"),
      },
    ] as never);
    prismaMock.notificationEvent.create.mockResolvedValue({
      id: "event-1",
    } as never);
    prismaMock.notification.create
      .mockResolvedValueOnce({ id: "notification-1" } as never)
      .mockResolvedValueOnce({ id: "notification-2" } as never);
    prismaMock.notification.update.mockResolvedValue({} as never);
    prismaMock.backgroundJob.create.mockResolvedValue({ id: "job-1" } as never);

    await queueUserCreatedNotifications({
      actorId: "admin-1",
      user: {
        id: "user-1",
        email: "new.user@example.com",
        name: "New User",
        locale: "en",
        role: Role.SCOPE_USER,
        status: UserStatus.ACTIVE,
      },
    });

    expect(prismaMock.notificationEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventType: "USER_CREATED",
        actorId: "admin-1",
        affectedUserId: "user-1",
      }),
    });
    expect(prismaMock.notification.create).toHaveBeenCalledTimes(2);
    expect(prismaMock.notification.update).toHaveBeenCalledTimes(2);
    expect(prismaMock.backgroundJob.create).toHaveBeenCalledTimes(2);
    expect(prismaMock.backgroundJob.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: expect.objectContaining({
          jobType: "notification_delivery",
          createdByUserId: "admin-1",
          payload: expect.stringMatching(
            /"notificationId":"notification-1".*\[notification:notification-1\]/,
          ),
        }),
      }),
    );
    expect(safeQueueTeamsMessages).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "USER_CREATED",
      }),
    );
  });

  it("deduplicates recipients and stores role-change notifications", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      {
        id: "admin-2",
        email: "member@example.com",
        name: "Also Member",
        locale: "fr",
        role: Role.PLATFORM_ADMIN,
        status: UserStatus.ACTIVE,
        createdAt: new Date("2026-04-19T10:00:00Z"),
      },
    ] as never);
    prismaMock.notificationEvent.create.mockResolvedValue({
      id: "event-2",
    } as never);
    prismaMock.notification.create.mockResolvedValue({
      id: "notification-3",
    } as never);
    prismaMock.notification.update.mockResolvedValue({} as never);
    prismaMock.backgroundJob.create.mockResolvedValue({ id: "job-3" } as never);

    await queueRoleChangedNotifications({
      actorId: "admin-1",
      user: {
        id: "user-2",
        email: "member@example.com",
        name: "Scoped Member",
        locale: "en",
        role: Role.SCOPE_ADMIN,
        status: UserStatus.ACTIVE,
      },
      previousRole: Role.SCOPE_USER,
      nextRole: Role.SCOPE_ADMIN,
    });

    expect(prismaMock.notification.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.notification.update).toHaveBeenCalledTimes(1);
    expect(prismaMock.backgroundJob.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        recipientEmail: "member@example.com",
        subject: expect.any(String),
      }),
    });
  });

  it("logs queue failures as structured operational events without raw identity values", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.user.findMany.mockRejectedValue(new Error("db unavailable"));

    await safeQueueUserCreatedNotifications({
      actorId: "admin-1",
      user: {
        id: "user-1",
        email: "new.user@example.com",
        name: "New User",
        locale: "en",
        role: Role.SCOPE_USER,
        status: UserStatus.ACTIVE,
      },
    });

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const raw = String(errorSpy.mock.calls[0][0]);
    const payload = JSON.parse(raw);
    expect(payload).toMatchObject({
      event: "notifications.queue_user_created_failed",
      component: "notifications",
      actorId: "admin-1",
      affectedUserId: "user-1",
    });
    expect(raw).not.toContain("new.user@example.com");
    expect(raw).not.toContain("New User");
  });

  it("skips a missing address and sends once when the actor also matches a configured role", async () => {
    prismaMock.notificationTypeConfiguration.findUnique.mockResolvedValue({
      enabled: true,
      notifyAffectedUser: true,
      notifyActingAdmin: true,
      recipientRoles: [Role.SCOPE_ADMIN],
    } as never);
    const actor = {
      id: "admin-1",
      email: "admin@example.com",
      name: "Admin",
      locale: "en",
    };
    prismaMock.user.findUnique.mockResolvedValue(actor as never);
    prismaMock.user.findMany.mockResolvedValue([actor] as never);
    prismaMock.notificationEvent.create.mockResolvedValue({
      id: "event",
    } as never);
    prismaMock.notification.create.mockResolvedValue({
      id: "notification",
    } as never);
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await queueUserCreatedNotifications({
        actorId: actor.id,
        user: {
          id: "user",
          email: "",
          name: "Private name",
          role: Role.SCOPE_USER,
          status: UserStatus.ACTIVE,
        },
      });
      expect(prismaMock.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { role: Role.SCOPE_ADMIN, status: UserStatus.ACTIVE },
        }),
      );
      expect(prismaMock.notification.create).toHaveBeenCalledExactlyOnceWith({
        data: expect.objectContaining({ recipientEmail: actor.email }),
      });
      expect(warning).toHaveBeenCalledTimes(1);
      const payload = String(warning.mock.calls[0][0]);
      expect(JSON.parse(payload)).toMatchObject({
        event: "notifications.recipient_missing_address",
        affectedUserId: "user",
      });
      expect(payload).not.toContain("Private name");
    } finally {
      warning.mockRestore();
    }
  });

  it.each([
    ["en", "Your account is pending approval", "Scope assignment changed"],
    ["de", "Ihr Konto wartet auf Freigabe", "Bereichszuordnung geändert"],
    [
      "es",
      "Tu cuenta está pendiente de aprobación",
      "Asignación de ámbito modificada",
    ],
    [
      "fr",
      "Votre compte est en attente d’approbation",
      "Affectation de périmètre modifiée",
    ],
    ["pt", "A sua conta aguarda aprovação", "Atribuição de âmbito alterada"],
  ])("renders new notification templates in %s", (locale, pending, scope) => {
    const recipient = {
      audience: "affected_user" as const,
      userName: "User",
      userEmail: "user@example.com",
      locale,
    };
    expect(
      renderNotificationTemplate({
        ...recipient,
        kind: "USER_CREATED",
        status: UserStatus.PENDING_APPROVAL,
      }).subject,
    ).toBe(pending);
    expect(
      renderNotificationTemplate({
        ...recipient,
        kind: "SCOPE_ASSIGNMENT_CHANGED",
        scopeChange: { name: "Project Alpha", assigned: false },
      }),
    ).toMatchObject({
      subject: scope,
      bodyText: expect.stringContaining("Project Alpha"),
    });
  });
});
