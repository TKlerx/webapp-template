import { expect, type Page } from "@playwright/test";

export async function assistantLauncher(page: Page) {
  // The launcher is server-rendered. Next mounts its announcer in a client effect.
  await expect(page.locator("next-route-announcer")).toBeAttached();
  return page.getByRole("button", { name: "Open assistant", exact: true });
}
