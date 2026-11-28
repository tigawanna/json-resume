import { Logger } from "@nestjs/common";
import { AdminAuditService } from "./admin-audit.service.js";

describe("AdminAuditService", () => {
  afterEach(() => vi.restoreAllMocks());

  it("logs the failure and rethrows the original value", async () => {
    const error = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const audit = new AdminAuditService();
    const failure = new Error("confirmation mismatch");

    await expect(
      audit.run({
        action: "truncate-table",
        actor: { id: "admin-1", email: "admin@example.com" },
        input: { table: "resume" },
        execute: async () => {
          throw failure;
        },
      }),
    ).rejects.toBe(failure);

    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('"outcome":"error"'));
    expect(error).toHaveBeenCalledWith(expect.stringContaining("confirmation mismatch"));
  });
});
