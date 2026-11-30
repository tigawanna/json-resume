import {
  creditLedgerQueryOptions,
  CreditLedgerResponse,
} from "@/data-access-layer/credits/credits-query-options";
import { TSRListPagination } from "@/components/pagination/TSRListPagination";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CreditsAccess } from "@/modules/credits/access";
import { formatLocaleDateTime } from "@/utils/date-helpers";
import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { LockKeyhole } from "lucide-react";

const ROUTE_ID = "/_dashboard/credits/";
const routeApi = getRouteApi(ROUTE_ID);
const PAGE_SIZE = 20;

const TYPE_LABELS: Record<string, string> = {
  monthly_grant: "Monthly grant",
  monthly_expiry: "Monthly expiry",
  admin_grant: "Bonus grant",
  admin_adjustment: "Adjustment",
  resume_spend: "Résumé created",
  resume_overdraft: "Résumé overdraft",
};

/** Append-only Premium ledger. Loading, anonymous, and free views never query it. */
export function CreditsLedgerList({
  access,
  userId,
}: {
  access: CreditsAccess;
  userId: string | null;
}) {
  const page = routeApi.useSearch().page ?? 1;

  return (
    <Card data-test="credits-ledger">
      <CardHeader>
        <CardTitle className="text-base">Ledger</CardTitle>
        <CardDescription>Every credit change on your account, newest first.</CardDescription>
      </CardHeader>
      <CardContent>
        {access === "premium" && userId ? (
          <LedgerQuery userId={userId} page={page} />
        ) : (
          <LedgerLocked access={access} />
        )}
      </CardContent>
    </Card>
  );
}

function LedgerQuery({ userId, page }: { userId: string; page: number }) {
  const query = useQuery(
    creditLedgerQueryOptions({ userId, enabled: true, page, perPage: PAGE_SIZE }),
  );
  if (query.isPending) {
    return (
      <div className="flex justify-center py-10">
        <Spinner className="size-6" />
      </div>
    );
  }
  if (query.error || !query.data) {
    return <p className="text-sm text-destructive">Could not load your credit activity.</p>;
  }

  return (
    <>
      <LedgerBody ledger={query.data} />
      <div className="mt-4">
        <TSRListPagination routeID={ROUTE_ID} totalPages={query.data.pagination.totalPages} />
      </div>
    </>
  );
}

function LedgerLocked({ access }: { access: CreditsAccess }) {
  return (
    <Empty data-test="credits-ledger-locked">
      <EmptyHeader>
        <LockKeyhole className="size-5 text-muted-foreground" />
        <EmptyTitle>Premium only</EmptyTitle>
        <EmptyDescription>
          {access === "loading"
            ? "Checking your premium access…"
            : "Credit activity is available after Premium access is active."}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function LedgerBody({ ledger }: { ledger: CreditLedgerResponse }) {
  if (ledger.items.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No credit activity yet</EmptyTitle>
          <EmptyDescription>
            Grants, expiries, and résumé spends will show up here.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="rounded-lg border" data-test="credits-ledger-list">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Change</TableHead>
            <TableHead>Amount</TableHead>
            <TableHead>Bucket</TableHead>
            <TableHead>When</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ledger.items.map((row) => (
            <TableRow key={row.id} data-test="credits-ledger-row">
              <TableCell>
                <span className="text-sm">{TYPE_LABELS[row.type] ?? row.type}</span>
                {row.reason ? (
                  <span className="block text-xs text-muted-foreground">{row.reason}</span>
                ) : null}
              </TableCell>
              <TableCell className="font-mono text-sm">
                {amountLabel({ amount: row.amount })}
              </TableCell>
              <TableCell>
                <Badge variant={row.bucket === "bonus" ? "secondary" : "outline"}>
                  {row.bucket}
                </Badge>
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {formatLocaleDateTime(row.createdAt)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function amountLabel({ amount }: { amount: number }): string {
  if (amount === 0) return "0";
  return amount > 0 ? `+${amount}` : `${amount}`;
}
