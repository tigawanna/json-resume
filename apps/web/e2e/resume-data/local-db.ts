import { expect, type Page } from "@playwright/test";

export async function waitForLocalDb(page: Page) {
  await page.waitForFunction(() => Boolean(window.__e2eEventSourcedDb), null, {
    timeout: 60_000,
  });
}

/**
 * Local writes are optimistic: the UI (and its toast) updates before the row reaches OPFS.
 * Call before `page.reload()` or navigating away, or the write can be lost.
 * Passes straight away on a page where the DB hasn't loaded, since nothing can be pending.
 */
export async function waitForLocalWrites(page: Page) {
  await page.waitForFunction(
    () => {
      const db = window.__e2eEventSourcedDb;
      if (!db) return true;
      return Object.values(db.collections).every((collection) =>
        [...collection._state.transactions.values()].every(
          (tx) => tx.state === "completed" || tx.state === "failed",
        ),
      );
    },
    null,
    { timeout: 10_000 },
  );
}

export async function reloadAfterLocalWrites(page: Page) {
  await waitForLocalWrites(page);
  await page.reload();
  await waitForLocalDb(page);
}

/** Items are `row-<id>`; their action buttons are `row-*-btn`. */
export const ROW_SELECTOR = '[data-test^="row-"]:not([data-test$="-btn"])';

export type RowAction = "edit" | "delete" | "clone" | "details";

const ROW_ACTION_TEST_IDS: Record<RowAction, string> = {
  edit: "row-edit-btn",
  delete: "row-delete-btn",
  clone: "row-clone-btn",
  details: "row-details-btn",
};

/** Clicks the action on the row containing `rowText`, so stale search results can't be hit. */
export async function clickTableRowAction(
  page: Page,
  tableTestId: string,
  action: RowAction,
  rowText: string,
) {
  const testId = ROW_ACTION_TEST_IDS[action];
  const row = page.getByTestId(tableTestId).locator(ROW_SELECTOR).filter({ hasText: rowText });
  await expect(row).toHaveCount(1);
  const direct = row.getByTestId(testId);
  if ((await direct.count()) > 0) {
    await direct.evaluate((el: HTMLButtonElement) => el.click());
    return;
  }
  // Menu-based rows (resource cards): open the actions dropdown first.
  await row.getByTestId("row-actions-btn").click();
  await page.getByTestId(testId).click();
}

export async function expectToast(page: Page, message: string) {
  await expect(page.getByText(message).last()).toBeVisible();
}
