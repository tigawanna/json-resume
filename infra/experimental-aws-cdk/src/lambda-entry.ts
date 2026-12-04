import type { APIGatewayProxyEventV2, Context } from "aws-lambda";
import { handler as nestHandler } from "./api-server.js";

/** NodejsFunction entry: positional Lambda args, then the Nest handler. */
export async function handler(event: APIGatewayProxyEventV2, _context: Context) {
  return nestHandler({ event });
}
