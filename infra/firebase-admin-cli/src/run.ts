import type { Auth, UserRecord } from "firebase-admin/auth";
import type { Command, Selector } from "./cli.js";
import { inspectUser, type InspectedUser } from "./inspect.js";

export type Report = {
  command: Command;
  checkedAt: string;
  count: number;
  users: InspectedUser[];
  nextPageToken?: string;
  notes: string[];
};

export async function run({ command, auth }: { command: Command; auth: Auth }): Promise<Report> {
  const notes: string[] = [];
  let records: UserRecord[];
  let nextPageToken: string | undefined;

  if (command.kind === "get") {
    records = [await findUser({ auth, selector: command.selector })];
  } else {
    const listed = await listUsers({ auth, command, notes });
    records = listed.records;
    nextPageToken = listed.nextPageToken;
  }

  return {
    command,
    checkedAt: new Date().toISOString(),
    count: records.length,
    users: records.map((record) => inspectUser({ record })),
    ...(nextPageToken ? { nextPageToken } : {}),
    notes,
  };
}

async function listUsers({
  auth,
  command,
  notes,
}: {
  auth: Auth;
  command: Extract<Command, { kind: "list" }>;
  notes: string[];
}): Promise<{ records: UserRecord[]; nextPageToken?: string }> {
  const result = await auth.listUsers(command.limit, command.pageToken);
  let records = result.users;

  if (command.verified !== undefined) {
    records = records.filter((record) => record.emailVerified === command.verified);
    notes.push(
      "verified filter is applied after fetching the page; follow nextPageToken to scan all users",
    );
  }

  if (command.match) {
    const needle = command.match.toLowerCase();
    records = records.filter((record) =>
      [record.uid, record.email, record.phoneNumber].some((value) =>
        value?.toLowerCase().includes(needle),
      ),
    );
    notes.push("match filter only searches the fetched page; follow nextPageToken for all users");
  }

  return {
    records,
    ...(result.pageToken ? { nextPageToken: result.pageToken } : {}),
  };
}

async function findUser({
  auth,
  selector,
}: {
  auth: Auth;
  selector: Selector;
}): Promise<UserRecord> {
  if (selector.field === "uid") return auth.getUser(selector.value);
  if (selector.field === "email") return auth.getUserByEmail(selector.value);
  return auth.getUserByPhoneNumber(selector.value);
}
