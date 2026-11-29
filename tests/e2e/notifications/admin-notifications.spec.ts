import { expect, test } from "@playwright/test";
import {
  NotificationEventType,
  NotificationStatus,
  Role,
  UserStatus,
} from "../../../generated/prisma/enums";
import {
  appBasePath,
  expectOnDashboard,
  loginWithPassword,
  openUserMenu,
} from "../helpers/auth";
import {
  assignUserToScope,
  deleteNotificationPageFixture,
  seedLocalUser,
  seedNotificationFixture,
  seedNotificationPageFixture,
  seedNotificationTypeConfiguration,
  updateUserStatus,
} from "../helpers/db";

function isNotificationQuery(
  url: URL,
  page: number,
  eventType: string | null,
  status: string | null,
) {
  return (
    url.pathname === `${appBasePath}/api/notifications` &&
    url.searchParams.get("page") === String(page) &&
    url.searchParams.get("eventType") === eventType &&
    url.searchParams.get("status") === status
  );
}

test("platform admin can manage notification settings and filter the notification log", async ({
  page,
}) => {
  await seedLocalUser({
    email: "e2e-notifications-admin@example.com",
    name: "E2E Notifications Admin",
    role: Role.PLATFORM_ADMIN,
    password: "AdminPass123",
    mustChangePassword: false,
  });

  await seedLocalUser({
    email: "e2e-notifications-user@example.com",
    name: "E2E Notifications User",
    role: Role.SCOPE_USER,
    password: "UserPass123",
    mustChangePassword: false,
  });

  await seedNotificationTypeConfiguration({
    eventType: NotificationEventType.ROLE_CHANGED,
    enabled: true,
    updatedByEmail: "e2e-notifications-admin@example.com",
  });

  await seedNotificationFixture({
    eventType: NotificationEventType.ROLE_CHANGED,
    actorEmail: "e2e-notifications-admin@example.com",
    affectedUserEmail: "e2e-notifications-user@example.com",
    recipientEmail: "e2e-notifications-user@example.com",
    recipientUserEmail: "e2e-notifications-user@example.com",
    locale: "en",
    subject: "Role changed for your account",
    status: NotificationStatus.SENT,
    sentAt: "2026-04-20T09:00:00.000Z",
  });

  await seedNotificationFixture({
    eventType: NotificationEventType.USER_STATUS_CHANGED,
    actorEmail: "e2e-notifications-admin@example.com",
    affectedUserEmail: "e2e-notifications-user@example.com",
    recipientEmail: "ops@example.com",
    locale: "en",
    subject: "User status update pending retry",
    status: NotificationStatus.RETRYING,
    retryCount: 2,
    lastError: "Mailbox busy",
  });

  await loginWithPassword(
    page,
    "e2e-notifications-admin@example.com",
    "AdminPass123",
  );
  await expectOnDashboard(page);

  await page.goto(`${appBasePath}/admin/notifications`);

  await expect(
    page.getByRole("heading", { name: "Notifications" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Manage notification event switches and inspect recent outbound delivery attempts.",
    ),
  ).toBeVisible();
  await expect(page.getByText("Role changed for your account")).toBeVisible();
  await expect(
    page.getByText("User status update pending retry"),
  ).toBeVisible();
  await expect(page.getByText("Mailbox busy")).toBeVisible();
  await expect(
    page.locator("article").filter({ hasText: "Queued" }).first(),
  ).toContainText("1");
  await expect(
    page.locator("article").filter({ hasText: "Sent" }).first(),
  ).toContainText("1");
  await expect(
    page.locator("article").filter({ hasText: "Failed" }).first(),
  ).toContainText("0");

  const roleChangedToggle = page.getByRole("checkbox", {
    name: "Role changed",
  });
  await expect(roleChangedToggle).toBeChecked();

  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes("/api/notifications/settings/ROLE_CHANGED") &&
        response.request().method() === "PATCH" &&
        response.status() === 200,
    ),
    roleChangedToggle.click(),
  ]);

  await expect(roleChangedToggle).not.toBeChecked();
  await expect(page.getByText("Notification type disabled")).toBeVisible();
  const actingAdmin = page
    .locator("article")
    .filter({ has: roleChangedToggle })
    .getByRole("checkbox", { name: "Acting administrator" });
  await actingAdmin.click();
  await expect(actingAdmin).toBeChecked();
  await expect(roleChangedToggle).not.toBeChecked();
  await actingAdmin.click();
  await expect(actingAdmin).not.toBeChecked();

  const eventFilter = page.getByRole("combobox", { name: "Filter by event" });
  const statusFilter = page.getByRole("combobox", { name: "Filter by status" });
  await test.step("the Assistant leaves the event filter clickable at 390 px", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const assistant = page.getByRole("button", { name: "Open assistant" });
    await eventFilter.evaluate((select) =>
      select.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await expect(assistant).not.toBeInViewport();
    await eventFilter.click({ trial: true });

    await assistant.press("Enter");
    await expect(
      page.getByRole("dialog", { name: "Assistant" }),
    ).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(assistant).toBeFocused();
  });
  await page.setViewportSize({ width: 320, height: 720 });
  const logRegion = page.getByRole("region", { name: "Notification log" });
  const hasInternalScroll = await logRegion.evaluate(
    (region) =>
      region.scrollWidth > region.clientWidth &&
      document.documentElement.scrollWidth === window.innerWidth,
  );
  expect(hasInternalScroll).toBe(true);
  await page.setViewportSize({ width: 1024, height: 768 });

  await eventFilter.selectOption("ROLE_CHANGED");
  await expect(page.getByText("Role changed for your account")).toBeVisible();
  await expect(page.getByText("User status update pending retry")).toHaveCount(
    0,
  );

  const combined = (url: URL) =>
    isNotificationQuery(url, 1, "ROLE_CHANGED", "SENT");
  await page.route(combined, (route) => route.abort(), { times: 1 });
  await statusFilter.selectOption("SENT");
  await expect(
    page.getByRole("alert").filter({ hasText: "Could not load notifications" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Retry", exact: true }).press("Enter");
  await expect(page.getByText("Role changed for your account")).toBeVisible();
  await expect(page.getByText("Mailbox busy")).toHaveCount(0);
  await expect(eventFilter).toHaveValue("ROLE_CHANGED");
  await expect(statusFilter).toHaveValue("SENT");

  // Deliver the older filter response last to protect against stale fetch results.
  let releaseStaleResponse!: () => void;
  const staleResponseGate = new Promise<void>((resolve) => {
    releaseStaleResponse = resolve;
  });
  const staleQuery = (url: URL) => isNotificationQuery(url, 1, null, "SENT");
  await page.route(staleQuery, async (route) => {
    const response = await route.fetch();
    await staleResponseGate;
    await route.fulfill({ response });
  });
  const staleResponse = page.waitForResponse((response) =>
    staleQuery(new URL(response.url())),
  );
  await eventFilter.selectOption("all");
  await statusFilter.selectOption("RETRYING");
  try {
    await expect(
      page.getByText("User status update pending retry"),
    ).toBeVisible();
  } finally {
    releaseStaleResponse();
  }
  await (await staleResponse).finished();
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByText("User status update pending retry"),
  ).toBeVisible();
  await expect(page.getByText("Role changed for your account")).toHaveCount(0);
  await eventFilter.selectOption("ROLE_CHANGED");
  await expect(
    page.getByText("No notifications match the selected filters."),
  ).toBeVisible();
  await page.context().addCookies([
    {
      name: "starter_app_locale",
      value: "de",
      domain: "localhost",
      path: "/",
    },
  ]);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.getByRole("combobox")).toHaveCount(2);
  await expect(page.getByRole("combobox").first()).toHaveAccessibleName(/.+/);
});

test("pages matching notification history and recovers without losing filters", async ({
  page,
}) => {
  const email = "e2e-notifications-paging@example.com";
  const password = "PagingPass123";
  await seedLocalUser({
    email,
    name: "Notification Paging Admin",
    role: Role.PLATFORM_ADMIN,
    password,
    mustChangePassword: false,
  });
  const prefix = `paging-${crypto.randomUUID()}`;
  const events: string[] = [];
  try {
    events.push(...seedNotificationPageFixture(prefix));
    await loginWithPassword(page, email, password);
    await expectOnDashboard(page);
    await openUserMenu(page);
    await page
      .getByRole("menuitem", { name: "Notifications", exact: true })
      .click();
    const log = page.getByRole("region", { name: "Notification log" });
    await page
      .getByRole("textbox", { name: "Notification ID" })
      .fill(`${prefix}-01`);
    await page.getByRole("button", { name: "Find notification" }).click();
    await expect(log.getByText("Paging record 01")).toBeVisible();
    await expect(log.getByRole("row")).toHaveCount(2);
    await page.getByRole("button", { name: "Clear lookup" }).click();
    const event = page.getByRole("combobox", { name: "Filter by event" });
    const status = page.getByRole("combobox", { name: "Filter by status" });
    const eventResponse = page.waitForResponse((response) =>
      isNotificationQuery(new URL(response.url()), 1, "ROLE_CHANGED", null),
    );
    await event.selectOption("ROLE_CHANGED");
    expect((await eventResponse).ok()).toBe(true);
    await status.selectOption("BOUNCED");

    const pager = page.getByRole("navigation", {
      name: "Notification log pages",
    });
    const next = pager.getByRole("button", { name: "Next" });
    await expect(pager.getByText("Page 1 of 2")).toBeVisible();
    await expect(log.getByRole("row")).toHaveCount(51);
    await expect(log.getByText("Paging record 51")).toBeVisible();
    await expect(log.getByText("Paging record 02")).toBeVisible();
    await expect(log.getByText("Paging record 01")).toHaveCount(0);
    const first = await page.request.get(
      `${appBasePath}/api/notifications?page=1&eventType=ROLE_CHANGED&status=BOUNCED`,
    );
    await expect(first).toBeOK();
    expect(
      (await first.json()).notifications.map(({ id }: { id: string }) => id),
    ).toEqual(
      Array.from(
        { length: 50 },
        (_, index) => `${prefix}-${String(51 - index).padStart(2, "0")}`,
      ),
    );

    const secondPage = (url: URL) =>
      isNotificationQuery(url, 2, "ROLE_CHANGED", "BOUNCED");
    await page.route(secondPage, (route) => route.abort(), { times: 1 });
    await next.press("Enter");
    await expect(next).toBeFocused();
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "Could not load notifications" }),
    ).toBeVisible();
    const response = page.waitForResponse(
      (result) => secondPage(new URL(result.url())) && result.ok(),
    );
    await page
      .getByRole("button", { name: "Retry", exact: true })
      .press("Enter");
    expect((await (await response).json()).notifications).toMatchObject([
      { id: `${prefix}-01` },
    ]);
    await expect(log.getByText("Paging record 01")).toBeVisible();
    await expect(pager.getByText("Page 2 of 2")).toBeVisible();
    await expect(
      page.locator("article").filter({ hasText: "Failed" }).last(),
    ).toContainText("1");
    await pager.getByRole("button", { name: "Previous" }).press("Enter");
    await expect(log.getByText("Paging record 51")).toBeVisible();

    await page.route(
      secondPage,
      (route) =>
        route.fulfill({
          json: { notifications: [], page: 2, limit: 50, total: 50 },
        }),
      { times: 1 },
    );
    await next.click();
    await page.getByRole("button", { name: "Return to page 1" }).click();
    await expect(log.getByText("Paging record 51")).toBeVisible();
    await expect(event).toHaveValue("ROLE_CHANGED");
    await expect(status).toHaveValue("BOUNCED");

    let finishOlderPage!: () => void;
    const heldPage = new Promise<void>((resolve) => {
      finishOlderPage = resolve;
    });
    await page.route(
      secondPage,
      async (route) => {
        const older = await route.fetch();
        await heldPage;
        await route.fulfill({ response: older });
      },
      { times: 1 },
    );
    try {
      const olderRequest = page.waitForRequest((request) =>
        secondPage(new URL(request.url())),
      );
      await next.click();
      await olderRequest;
      await event.selectOption("USER_CREATED");
      await expect(log.getByText("Different event")).toBeVisible();
      await expect(pager.getByText("Page 1 of 1")).toBeVisible();
      const olderResponse = page.waitForResponse((response) =>
        secondPage(new URL(response.url())),
      );
      finishOlderPage();
      await (await olderResponse).finished();
      await expect(log.getByText("Different event")).toBeVisible();
      await expect(log.getByText("Paging record 01")).toHaveCount(0);
    } finally {
      finishOlderPage();
    }
  } finally {
    updateUserStatus(email, UserStatus.INACTIVE);
    deleteNotificationPageFixture(events);
  }
});

test("notification settings save independently and recover from a rejected request", async ({
  page,
}) => {
  const email = "e2e-notifications-admin@example.com";
  const password = "AdminPass123";
  await seedLocalUser({
    email,
    name: "E2E Notification Settings",
    role: Role.PLATFORM_ADMIN,
    password,
    mustChangePassword: false,
  });
  const eventTypes = [
    NotificationEventType.ROLE_CHANGED,
    NotificationEventType.USER_STATUS_CHANGED,
  ];
  for (const eventType of eventTypes) {
    await seedNotificationTypeConfiguration({
      eventType,
      enabled: true,
      updatedByEmail: email,
    });
  }
  await loginWithPassword(page, email, password);
  await expectOnDashboard(page);
  await page.goto(`${appBasePath}/admin/notifications`);

  const first = page.getByRole("checkbox", {
    name: "Role changed",
    exact: true,
  });
  const second = page.getByRole("checkbox", {
    name: "User status changed",
    exact: true,
  });
  const pending = new Map<string, () => void>();
  const patchPattern = "**/api/notifications/settings/*";
  const requests: string[] = [];
  await page.route(patchPattern, async (route) => {
    const eventType = new URL(route.request().url()).pathname.split("/").pop()!;
    requests.push(eventType);
    await new Promise<void>((release) => pending.set(eventType, release));
    await route.continue();
  });
  try {
    await first.press("Space");
    await expect(first).toBeDisabled();
    await first.press("Space");
    await expect(second).toBeEnabled();
    await second.click();
    await expect(second).toBeDisabled();
    await expect.poll(() => [...pending.keys()]).toEqual(eventTypes);
    pending.get(eventTypes[1])?.();
    await expect(second).toBeEnabled();
    await expect(second).not.toBeChecked();
    await expect(first).toBeDisabled();
    pending.get(eventTypes[0])?.();
    await expect(first).toBeEnabled();
    await expect(first).not.toBeChecked();
    expect(requests).toEqual(eventTypes);
  } finally {
    for (const release of pending.values()) release();
    await page.unroute(patchPattern);
  }

  await page.route(patchPattern, (route) => route.abort("failed"), {
    times: 1,
  });
  await first.click();
  await expect(
    page.getByText("Could not save notification setting"),
  ).toBeVisible();
  await expect(first).toBeEnabled();
  await expect(first).not.toBeChecked();
  await first.click();
  await expect(first).toBeChecked();
});

test("scoped users cannot open notification administration", async ({
  page,
}) => {
  const email = "e2e-notifications-scope@example.com";
  await seedLocalUser({
    email,
    name: "E2E Notification Scope",
    role: Role.SCOPE_USER,
    password: "UserPass123",
    mustChangePassword: false,
  });
  await loginWithPassword(page, email, "UserPass123");
  await expectOnDashboard(page);
  await page.goto(`${appBasePath}/admin/notifications`);
  await expectOnDashboard(page);
  const log = await page.request.get(`${appBasePath}/api/notifications?page=2`);
  expect(log.status()).toBe(403);
  const response = await page.request.patch(
    `${appBasePath}/api/notifications/settings/ROLE_CHANGED`,
    { data: { enabled: false } },
  );
  expect(response.status()).toBe(403);
});

test("scope admins can read their own log without managing notification settings", async ({
  page,
}) => {
  const email = "e2e-notifications-scope-admin@example.com";
  const password = "ScopeAdminPass123";
  await seedLocalUser({
    email,
    name: "Notification Scope Admin",
    role: Role.SCOPE_ADMIN,
    password,
    mustChangePassword: false,
  });
  const scopeId = assignUserToScope(email, {
    code: "notifications-owned",
    name: "Owned Notifications",
  });
  const allowed = seedNotificationFixture({
    eventType: NotificationEventType.ROLE_CHANGED,
    scopeIds: [scopeId],
    recipientEmail: "outside-copy@example.com",
    subject: "Authorized notification",
    lastError: "Private provider error",
  });
  const denied = seedNotificationFixture({
    eventType: NotificationEventType.ROLE_CHANGED,
    scopeIds: ["other-scope"],
    recipientEmail: "outside-scope@example.com",
    subject: "Unrelated notification",
  });
  await loginWithPassword(page, email, password);
  await expectOnDashboard(page);
  await openUserMenu(page);
  await page
    .getByRole("menuitem", { name: "Notifications", exact: true })
    .click();
  await expect(page.getByText("Authorized notification")).toBeVisible();
  await expect(page.getByText("Unrelated notification")).toHaveCount(0);
  await expect(page.getByText("Private provider error")).toHaveCount(0);
  await expect(page.getByText("outside-copy@example.com")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Notification settings" }),
  ).toHaveCount(0);

  const lookup = (id: string) =>
    page.request.get(
      `${appBasePath}/api/notifications?page=1&notificationId=${id}`,
    );
  expect(await (await lookup(allowed)).json()).toMatchObject({ total: 1 });
  expect(await (await lookup(denied)).json()).toMatchObject({
    total: 0,
    notifications: [],
  });
  expect(
    (
      await page.request.get(`${appBasePath}/api/notifications/settings`)
    ).status(),
  ).toBe(403);
});
