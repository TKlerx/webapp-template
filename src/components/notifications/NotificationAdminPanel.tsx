"use client";

import { useRef, useState } from "react";
import {
  Badge,
  Button,
  Checkbox,
  NativeSelect,
  TextInput,
} from "@mantine/core";
import { DataTable } from "mantine-datatable";
import { useTranslations } from "next-intl";
import { withBasePath } from "@/lib/base-path";
import { useToast } from "@/components/ui/Toast";
import { Role } from "../../../generated/prisma/enums";
import type { RecipientRules } from "@/services/notifications/admin";

type NotificationConfig = RecipientRules & {
  eventType: string;
  enabled: boolean;
  updatedByUserId?: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
};

type NotificationLogRow = {
  id: string;
  eventId: string;
  eventType: string;
  recipientEmail: string;
  locale: string;
  subject: string;
  status: string;
  retryCount: number;
  providerMessageId: string | null;
  lastError: string | null;
  sentAt: string | Date | null;
  createdAt: string | Date;
  updatedAt: string | Date;
};

const ALL_FILTER = "all";
const LOG_STATUSES = [
  "QUEUED",
  "SENDING",
  "RETRYING",
  "SENT",
  "FAILED",
  "BOUNCED",
];

type NotificationPage = {
  notifications: NotificationLogRow[];
  page: number;
  limit: number;
  total: number;
};

type LogQuery = {
  eventType: string;
  status: string;
  page: number;
  notificationId?: string;
};

const initialQuery: LogQuery = {
  eventType: ALL_FILTER,
  status: ALL_FILTER,
  page: 1,
};

type LogState =
  | { status: "ready" | "loading" | "error" }
  | { status: "out-of-range"; lastPage: number };

export function NotificationAdminPanel({
  initialConfigs,
  initialPage,
  eventTypes,
}: {
  initialConfigs: NotificationConfig[];
  initialPage: NotificationPage;
  eventTypes: readonly string[];
}) {
  const t = useTranslations("notifications");
  const tUsers = useTranslations("users");
  const { pushToast } = useToast();
  const [configs, setConfigs] = useState(initialConfigs);
  const [query, setQuery] = useState(initialQuery);
  const [lookup, setLookup] = useState("");
  const [result, setResult] = useState({
    query: initialQuery,
    data: initialPage,
  });
  const [logState, setLogState] = useState<LogState>({ status: "ready" });
  const pendingSaves = useRef(new Set<string>());
  const [busyEventTypes, setBusyEventTypes] = useState(new Set<string>());
  const latestLogRequest = useRef(0);
  const logHeading = useRef<HTMLHeadingElement>(null);

  const sameFilters =
    result.query.eventType === query.eventType &&
    result.query.status === query.status &&
    result.query.notificationId === query.notificationId;
  const notifications = sameFilters ? result.data.notifications : [];
  const totalPages = Math.max(
    1,
    Math.ceil(result.data.total / result.data.limit),
  );
  const loading = logState.status === "loading";
  const canGoPrevious = logState.status === "ready" && result.data.page > 1;
  const canGoNext =
    logState.status === "ready" && result.data.page < totalPages;

  async function refreshNotifications(nextQuery: LogQuery) {
    const requestId = ++latestLogRequest.current;
    setQuery(nextQuery);
    setLogState({ status: "loading" });
    try {
      const params = new URLSearchParams({ page: String(nextQuery.page) });
      if (nextQuery.eventType !== ALL_FILTER)
        params.set("eventType", nextQuery.eventType);
      if (nextQuery.status !== ALL_FILTER)
        params.set("status", nextQuery.status);
      if (nextQuery.notificationId)
        params.set("notificationId", nextQuery.notificationId);

      const response = await fetch(
        withBasePath(`/api/notifications?${params}`),
      );
      const payload = (await response.json()) as NotificationPage | null;
      if (requestId !== latestLogRequest.current) return;
      if (
        !response.ok ||
        !Array.isArray(payload?.notifications) ||
        payload.page !== nextQuery.page ||
        !Number.isSafeInteger(payload.limit) ||
        payload.limit < 1 ||
        !Number.isSafeInteger(payload.total) ||
        payload.total < 0
      ) {
        setLogState({ status: "error" });
        return;
      }

      const lastPage = Math.max(1, Math.ceil(payload.total / payload.limit));
      if (payload.page > lastPage) {
        setLogState({ status: "out-of-range", lastPage });
        return;
      }
      setResult({ query: nextQuery, data: payload });
      setLogState({ status: "ready" });
    } catch {
      if (requestId === latestLogRequest.current)
        setLogState({ status: "error" });
    }
  }

  function recoverLog(nextQuery: LogQuery) {
    logHeading.current?.focus();
    void refreshNotifications(nextQuery);
  }

  async function saveConfig(
    config: NotificationConfig,
    patch: Partial<RecipientRules & { enabled: boolean }>,
  ) {
    const { eventType } = config;
    if (pendingSaves.current.has(eventType)) return;
    pendingSaves.current.add(eventType);
    setBusyEventTypes(new Set(pendingSaves.current));
    try {
      const response = await fetch(
        withBasePath(
          `/api/notifications/settings/${encodeURIComponent(config.eventType)}`,
        ),
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(patch),
        },
      );

      const payload = (await response.json()) as {
        config?: NotificationConfig;
      } | null;
      const saved = payload?.config;

      if (
        !response.ok ||
        saved?.eventType !== eventType ||
        typeof saved.enabled !== "boolean" ||
        typeof saved.updatedAt !== "string" ||
        Number.isNaN(Date.parse(saved.updatedAt))
      ) {
        pushToast(t("saveFailed"));
        return;
      }

      setConfigs((current) =>
        current.map((item) =>
          item.eventType === eventType ? { ...item, ...saved } : item,
        ),
      );
      pushToast(
        patch.enabled === undefined
          ? t("recipientRulesSaved")
          : saved.enabled
            ? t("enabledSaved")
            : t("disabledSaved"),
      );
    } catch {
      pushToast(t("saveFailed"));
    } finally {
      pendingSaves.current.delete(eventType);
      setBusyEventTypes(new Set(pendingSaves.current));
    }
  }

  const summary = {
    queued: notifications.filter(
      (item) => item.status === "QUEUED" || item.status === "RETRYING",
    ).length,
    sent: notifications.filter((item) => item.status === "SENT").length,
    failed: notifications.filter(
      (item) => item.status === "FAILED" || item.status === "BOUNCED",
    ).length,
  };

  return (
    <div className="space-y-8">
      {configs.length > 0 && (
        <section className="rounded-lg border border-[var(--border)] bg-[var(--panel)] p-4 sm:p-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h2 className="text-xl font-semibold">{t("settingsTitle")}</h2>
              <p className="mt-1 text-sm text-[var(--muted-foreground)]">
                {t("settingsDescription")}
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {configs.map((config) => (
              <article
                key={config.eventType}
                className="min-w-0 rounded-lg border border-[var(--border)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">
                      {t(`eventTypes.${config.eventType}`)}
                    </h3>
                    <p className="mt-1 font-mono text-xs break-all text-[var(--muted-foreground)]">
                      {config.eventType}
                    </p>
                  </div>
                  <Checkbox
                    aria-label={t(`eventTypes.${config.eventType}`)}
                    checked={config.enabled}
                    disabled={busyEventTypes.has(config.eventType)}
                    label={config.enabled ? t("enabled") : t("disabled")}
                    onChange={(event) =>
                      void saveConfig(config, {
                        enabled: event.currentTarget.checked,
                      })
                    }
                  />
                </div>
                <fieldset
                  className="mt-3 space-y-2"
                  disabled={busyEventTypes.has(config.eventType)}
                >
                  <legend className="text-sm font-medium">
                    {t("recipients")}
                  </legend>
                  <Checkbox
                    label={t("affectedUser")}
                    checked={config.notifyAffectedUser}
                    onChange={(event) =>
                      void saveConfig(config, {
                        notifyAffectedUser: event.currentTarget.checked,
                      })
                    }
                  />
                  <Checkbox
                    label={t("actingAdministrator")}
                    checked={config.notifyActingAdmin}
                    onChange={(event) =>
                      void saveConfig(config, {
                        notifyActingAdmin: event.currentTarget.checked,
                      })
                    }
                  />
                  {Object.values(Role).map((role) => (
                    <Checkbox
                      key={role}
                      label={tUsers(`roles.${role}`)}
                      checked={config.recipientRoles?.includes(role) ?? false}
                      onChange={(event) => {
                        const roles = config.recipientRoles ?? [];
                        void saveConfig(config, {
                          recipientRoles: event.currentTarget.checked
                            ? [...roles, role]
                            : roles.filter((item) => item !== role),
                        });
                      }}
                    />
                  ))}
                </fieldset>
                <p className="mt-3 text-xs text-[var(--muted-foreground)]">
                  {t("updatedAt", { value: formatDate(config.updatedAt) })}
                </p>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2
              ref={logHeading}
              tabIndex={-1}
              className="text-xl font-semibold focus-visible:outline-ring"
            >
              {t("logTitle")}
            </h2>
            <p className="mt-1 text-sm text-[var(--muted-foreground)]">
              {t("logDescription")}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <NativeSelect
              label={t("eventFilter")}
              onChange={(event) => {
                const value = event.currentTarget.value;
                void refreshNotifications({
                  ...query,
                  eventType: value,
                  page: 1,
                });
              }}
              value={query.eventType}
              data={[
                { value: ALL_FILTER, label: t("allEvents") },
                ...eventTypes.map((eventType) => ({
                  value: eventType,
                  label: t(`eventTypes.${eventType}`),
                })),
              ]}
            />

            <NativeSelect
              label={t("statusFilter")}
              onChange={(event) => {
                const value = event.currentTarget.value;
                void refreshNotifications({ ...query, status: value, page: 1 });
              }}
              value={query.status}
              data={[
                { value: ALL_FILTER, label: t("allStatuses") },
                ...LOG_STATUSES.map((status) => ({
                  value: status,
                  label: t(`statuses.${status}`),
                })),
              ]}
            />
          </div>
        </div>

        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void refreshNotifications({
              ...initialQuery,
              notificationId: lookup.trim(),
            });
          }}
        >
          <TextInput
            label={t("lookupId")}
            value={lookup}
            onChange={(event) => setLookup(event.currentTarget.value)}
            required
            pattern={"[a-zA-Z0-9_\\-]{1,128}"}
            maxLength={128}
          />
          <Button type="submit" variant="default">
            {t("findNotification")}
          </Button>
          {query.notificationId && (
            <Button
              variant="subtle"
              type="button"
              onClick={() => {
                setLookup("");
                void refreshNotifications(initialQuery);
              }}
            >
              {t("clearLookup")}
            </Button>
          )}
        </form>

        {sameFilters && (
          <>
            <p className="text-sm text-muted-foreground">{t("pageSummary")}</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <SummaryCard label={t("summaryQueued")} value={summary.queued} />
              <SummaryCard label={t("summarySent")} value={summary.sent} />
              <SummaryCard label={t("summaryFailed")} value={summary.failed} />
            </div>
            <nav
              aria-label={t("paginationLabel")}
              className="flex flex-wrap items-center gap-2"
            >
              <Button
                type="button"
                variant="default"
                aria-disabled={!canGoPrevious}
                className="aria-disabled:opacity-60"
                onClick={() => {
                  if (canGoPrevious)
                    void refreshNotifications({
                      ...query,
                      page: result.data.page - 1,
                    });
                }}
              >
                {t("previousPage")}
              </Button>
              <span role="status">
                {t("pageIndicator", {
                  page: result.data.page,
                  total: totalPages,
                })}
              </span>
              <Button
                type="button"
                variant="default"
                aria-disabled={!canGoNext}
                className="aria-disabled:opacity-60"
                onClick={() => {
                  if (canGoNext)
                    void refreshNotifications({
                      ...query,
                      page: result.data.page + 1,
                    });
                }}
              >
                {t("nextPage")}
              </Button>
            </nav>
          </>
        )}

        {logState.status === "error" && (
          <div className="space-y-2">
            <p role="alert">{t("loadFailed")}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="default"
                onClick={() => recoverLog(query)}
              >
                {t("retry")}
              </Button>
              {(!sameFilters || query.page !== result.query.page) && (
                <Button
                  type="button"
                  variant="default"
                  onClick={() => recoverLog(result.query)}
                >
                  {t("returnToResults")}
                </Button>
              )}
            </div>
          </div>
        )}
        {logState.status === "out-of-range" && (
          <div className="space-y-2">
            <p role="alert">{t("pageUnavailable")}</p>
            <Button
              type="button"
              variant="default"
              onClick={() => recoverLog({ ...query, page: logState.lastPage })}
            >
              {t("returnToPage", { page: logState.lastPage })}
            </Button>
          </div>
        )}

        {loading && (
          <p className="text-sm text-muted-foreground" role="status">
            {t("loading")}
          </p>
        )}

        {notifications.length > 0 ? (
          <DataTable
            aria-label={t("logTitle")}
            aria-busy={loading}
            backgroundColor="var(--panel)"
            borderColor="var(--border)"
            borderRadius="md"
            withTableBorder
            classNames={{ table: "min-w-[760px]" }}
            records={notifications}
            scrollAreaProps={{
              viewportProps: {
                role: "region",
                "aria-label": t("logTitle"),
                tabIndex: 0,
                className:
                  "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              },
            }}
            columns={[
              {
                accessor: "createdAt",
                title: t("createdAtLabel"),
                render: ({ createdAt }) => formatDate(createdAt),
              },
              {
                accessor: "eventType",
                title: t("eventLabel"),
                render: ({ eventType }) => (
                  <>
                    <div className="font-medium">
                      {t(`eventTypes.${eventType}`)}
                    </div>
                    <div className="font-mono text-xs text-muted-foreground">
                      {eventType}
                    </div>
                  </>
                ),
              },
              {
                accessor: "recipientEmail",
                title: t("recipientLabel"),
                render: ({ recipientEmail, locale }) => (
                  <>
                    <div className="wrap-anywhere">{recipientEmail}</div>
                    <div className="text-xs text-muted-foreground">
                      {t("localeValue", { locale })}
                    </div>
                  </>
                ),
              },
              {
                accessor: "status",
                title: t("statusLabel"),
                render: ({ status }) => (
                  <Badge variant="light">{t(`statuses.${status}`)}</Badge>
                ),
              },
              {
                accessor: "subject",
                title: t("subjectLabel"),
                cellsClassName: "max-w-[20rem] wrap-anywhere",
              },
              {
                accessor: "details",
                title: t("detailsLabel"),
                render: ({ id, sentAt, retryCount, lastError }) => (
                  <>
                    <div className="font-mono text-xs text-muted-foreground">
                      {t("lookupId")} {id}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {sentAt
                        ? t("sentAtValue", { value: formatDate(sentAt) })
                        : t("notSentYet")}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {t("retryCountValue", { count: retryCount })}
                    </div>
                    {lastError && (
                      <div className="mt-1 max-w-[18rem] wrap-anywhere text-xs text-rose-700 dark:text-rose-300">
                        {lastError}
                      </div>
                    )}
                  </>
                ),
              },
            ]}
          />
        ) : logState.status === "ready" ? (
          <div className="rounded-lg border border-dashed border-border bg-panel p-6 text-sm text-muted-foreground">
            {t("empty")}
          </div>
        ) : null}
      </section>
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <article className="rounded-lg border border-[var(--border)] bg-[var(--panel)] p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted-foreground)]">
        {label}
      </p>
      <p className="mt-3 font-mono text-3xl font-semibold">{value}</p>
    </article>
  );
}

function formatDate(value: string | Date | null) {
  if (!value) {
    return "-";
  }

  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
