import { parseArgs } from "node:util";

export class UsageError extends Error {}

export type Selector = { field: "uid" | "email" | "phone"; value: string };

export type Command =
  | { kind: "get"; selector: Selector }
  | {
      kind: "list";
      limit: number;
      pageToken?: string;
      verified?: boolean;
      match?: string;
    };

type Values = {
  uid?: string;
  email?: string;
  phone?: string;
  limit?: string;
  "page-token"?: string;
  match?: string;
  verified?: boolean;
  unverified?: boolean;
};

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1000;

const options = {
  uid: { type: "string" },
  email: { type: "string" },
  phone: { type: "string" },
  limit: { type: "string" },
  "page-token": { type: "string" },
  match: { type: "string" },
  verified: { type: "boolean" },
  unverified: { type: "boolean" },
} as const;

export function parseCommand({ argv }: { argv: string[] }): Command {
  const [name, ...rest] = argv;
  if (!name) throw new UsageError("Missing command");
  if (name !== "get" && name !== "list") {
    throw new UsageError(`Unknown firebase-admin command: ${name}`);
  }

  const { values, positionals } = parseArgs({
    args: rest,
    options,
    allowPositionals: true,
  });

  if (name === "get") return parseGet({ values, positionals });
  return parseList({ values, positionals });
}

function parseGet({ values, positionals }: { values: Values; positionals: string[] }): Command {
  if (
    values.limit ||
    values["page-token"] ||
    values.match ||
    values.verified ||
    values.unverified
  ) {
    throw new UsageError("list-only options cannot be used with get");
  }
  if (positionals.length > 1) {
    throw new UsageError("get accepts at most one positional selector");
  }

  const selectors: Selector[] = [];
  if (values.uid) selectors.push({ field: "uid", value: values.uid });
  if (values.email) selectors.push({ field: "email", value: values.email });
  if (values.phone) selectors.push({ field: "phone", value: values.phone });
  if (positionals.length === 1) selectors.push(inferSelector({ value: positionals[0] }));

  if (selectors.length !== 1) {
    throw new UsageError(
      "get needs exactly one of: --uid, --email, --phone, or a positional value",
    );
  }
  return { kind: "get", selector: selectors[0] };
}

function parseList({ values, positionals }: { values: Values; positionals: string[] }): Command {
  if (values.uid || values.email || values.phone) {
    throw new UsageError("get-only selectors cannot be used with list");
  }
  if (positionals.length > 0) throw new UsageError("list does not accept positional values");
  if (values.verified && values.unverified) {
    throw new UsageError("use either --verified or --unverified, not both");
  }

  const limit = values.limit === undefined ? DEFAULT_LIMIT : Number(values.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new UsageError(`--limit must be an integer between 1 and ${MAX_LIMIT}`);
  }

  return {
    kind: "list",
    limit,
    ...(values["page-token"] ? { pageToken: values["page-token"] } : {}),
    ...(values.match ? { match: values.match } : {}),
    ...(values.verified ? { verified: true } : {}),
    ...(values.unverified ? { verified: false } : {}),
  };
}

function inferSelector({ value }: { value: string }): Selector {
  if (!value) throw new UsageError("selector value cannot be empty");
  if (value.includes("@")) return { field: "email", value };
  if (value.startsWith("+")) return { field: "phone", value };
  return { field: "uid", value };
}
