import type { Page } from "@playwright/test";

export async function signUp(page: Page) {
  await page.addInitScript(() => {
    const hideDevtools = () => {
      for (const el of document.querySelectorAll('[aria-label="Open TanStack Devtools"]')) {
        (el as HTMLElement).style.setProperty("display", "none", "important");
      }
    };
    const observer = new MutationObserver(hideDevtools);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    hideDevtools();
  });

  const uniqueId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const email = `e2e-${uniqueId}@example.com`;
  const password = "test-password-123";

  await page.goto("/auth/signup");
  await page.getByLabel("First name", { exact: true }).fill("E2E");
  await page.getByLabel("Last name", { exact: true }).fill("User");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.waitForURL("**/dashboard");

  return { email, password, uniqueId };
}
