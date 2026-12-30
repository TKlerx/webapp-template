import { expect, test } from "@playwright/test";
import { Role } from "../../generated/prisma/enums";
import {
  expectOnDashboard,
  loginWithPassword,
  openUserMenu,
} from "./helpers/auth";
import { seedLocalUser } from "./helpers/db";

test.use({ hasTouch: true });

test("locale switcher reloads the app with the selected language", async ({
  page,
}) => {
  await page.context().addCookies([
    {
      name: "starter_app_locale",
      value: "en",
      domain: "localhost",
      path: "/",
    },
  ]);

  await seedLocalUser({
    email: "e2e-locale-user@example.com",
    name: "E2E Locale User",
    role: Role.SCOPE_USER,
    password: "LocalePass123",
    mustChangePassword: false,
  });

  await loginWithPassword(page, "e2e-locale-user@example.com", "LocalePass123");
  await expectOnDashboard(page);

  const trigger = page.getByRole("button", { name: "Open user menu" });
  const accountMenu = page.getByRole("menu", { name: "Open user menu" });
  const languageMenu = accountMenu.getByRole("menuitem", {
    name: "English",
    exact: true,
    expanded: false,
  });
  const english = accountMenu
    .getByRole("menu")
    .getByRole("menuitem", { name: "English", exact: true });
  const german = page.getByRole("menuitem", { name: "Deutsch", exact: true });
  for (const key of ["Enter", "Space", "ArrowRight"]) {
    await test.step(`${key} opens the language menu and moves focus into it`, async () => {
      await trigger.press("Enter");
      await expect(trigger).toHaveAttribute("aria-expanded", "true");
      // Mantine moves focus into the account menu after it expands.
      await expect(accountMenu.locator(":focus")).toHaveCount(1);
      await page.keyboard.press("e");
      await expect(languageMenu).toBeFocused();
      await page.keyboard.press(key);
      await expect(english).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(german).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
      await expect(accountMenu).toBeHidden();
    });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await trigger.tap();
  await languageMenu.tap();
  await expect(german).toBeInViewport({ ratio: 1 });
  const localeResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/locale") &&
      response.request().method() === "POST",
  );
  await german.tap();
  expect((await localeResponse).ok()).toBe(true);

  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(
    page.getByRole("heading", { name: /Willkommen zuruck/i }),
  ).toBeVisible({
    timeout: 15000,
  });
  await openUserMenu(page, "Benutzermenü öffnen");
  await expect(page.getByRole("menuitem", { name: /Deutsch/ })).toBeVisible();

  const themeResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/theme") &&
      response.request().method() === "PATCH",
  );
  await page.getByRole("menuitem", { name: "Dunkelmodus" }).tap();
  expect((await themeResponse).ok()).toBe(true);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");

  const assistant = page.getByRole("button", { name: "Assistent öffnen" });
  await assistant.tap();
  const dialog = page.getByRole("dialog", { name: "Assistent", exact: true });
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await expect(
    dialog.getByRole("textbox", { name: "Nachricht" }),
  ).toBeEditable();
  await dialog.getByRole("button", { name: "Assistent schließen" }).tap();
  await expect(dialog).toBeHidden();
});
