import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Alert } from "@mantine/core";
import { NotificationAdminPanel } from "@/components/notifications/NotificationAdminPanel";
import { requireSession } from "@/lib/auth";
import { getUserScopeIds } from "@/lib/rbac";
import {
  getSupportedNotificationEventTypes,
  hasMailboxAuthenticationFailure,
  listNotificationLogPage,
  listNotificationTypeConfigurations,
} from "@/services/notifications/admin";
import { Role } from "../../../../../generated/prisma/enums";
import "./notifications.css";

export default async function AdminNotificationsPage() {
  const user = await requireSession();
  const t = await getTranslations("notifications");

  const canManage = user.role === Role.PLATFORM_ADMIN;
  if (!canManage && user.role !== Role.SCOPE_ADMIN) {
    redirect("/dashboard");
  }

  const [configs, logPage, mailboxAuthenticationFailed] = await Promise.all([
    canManage ? listNotificationTypeConfigurations() : [],
    listNotificationLogPage(1, {
      scopeIds: canManage ? undefined : await getUserScopeIds(user.id),
    }),
    canManage && hasMailboxAuthenticationFailure(),
  ]);

  return (
    <div className="space-y-6">
      <div className="max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-[0.24em] text-[var(--muted-foreground)]">
          {t("eyebrow")}
        </p>
        <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">
          {t("title")}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted-foreground)] sm:text-base">
          {t(canManage ? "description" : "scopedLogDescription")}
        </p>
      </div>
      {mailboxAuthenticationFailed && (
        <Alert color="red" role="alert">
          {t("mailboxAuthenticationFailed")}
        </Alert>
      )}
      <NotificationAdminPanel
        initialConfigs={configs}
        initialPage={logPage}
        eventTypes={getSupportedNotificationEventTypes()}
      />
    </div>
  );
}
