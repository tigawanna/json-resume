import { z } from "zod";

/**
 * Firebase appends `mode` and `oobCode` to the email action link. Invalid or
 * missing values are treated as absent so search validation never throws during
 * route matching; the page renders a recovery message instead.
 */
export const authActionSearchSchema = z.object({
  mode: z.enum(["resetPassword", "verifyEmail"]).optional().catch(undefined),
  oobCode: z.string().min(1).optional().catch(undefined),
  returnTo: z.string().optional().catch(undefined),
});
