# Data sources and route checklist

## React Query: server-paginated

```tsx
const { data, isPending } = useQuery(thingsQueryOptions({ page, perPage: ADMIN_LIST_PER_PAGE, q }));
const items = data?.items ?? [];
const totalPages = data?.pagination.totalPages ?? 0;
```

Use `useQuery` plus a pending early return when the scaffold can show a pending
shell. `useSuspenseQuery` is fine when the route already has a `pendingComponent`
and only empty versus loaded states remain.

## TanStack DB: live query

Drive search and paging in the query builder so incremental maintenance remains
intact.

```tsx
const q = search.q ?? "";
const keyword = q.trim();
const offset = (page - 1) * ADMIN_LIST_PER_PAGE;

const { data: items } = useLiveQuery(
  (query) => {
    const base = query.from({ row: collection });
    const filtered = keyword
      ? base.where(({ row }) =>
          or(ilike(row.name, `%${keyword}%`), ilike(row.searchableText, `%${keyword}%`)),
        )
      : base;
    return filtered
      .orderBy(({ row }) => row.updatedAt, "desc")
      .limit(ADMIN_LIST_PER_PAGE)
      .offset(offset);
  },
  [keyword, offset],
);

const { data: totals } = useLiveQuery(
  (query) => {
    const base = query.from({ row: collection });
    const filtered = keyword
      ? base.where(({ row }) =>
          or(ilike(row.name, `%${keyword}%`), ilike(row.searchableText, `%${keyword}%`)),
        )
      : base;
    return filtered.select(({ row }) => ({ total: count(row.id) }));
  },
  [keyword],
);
```

Feed the live query the committed URL `q`, not the local input value. Do not
`Array.filter` or `Array.slice` live-query results. Empty state uses the matching
count, not the current page slice.

## Reducing effect noise

| Smell                                    | Prefer                                 |
| ---------------------------------------- | -------------------------------------- |
| Syncing input ↔ URL by hand              | `usePageSearchQuery`                   |
| Page `navigate` + `useTransition`        | `TSRListPagination`                    |
| Multiple effects for one async lifecycle | One effect or the existing domain hook |
| Effects that only derive render flags    | Compute during render / early returns  |

## Route checklist

1. `validateSearch`: `page`, `q`, plus sort/filter enums.
2. `beforeLoad`: admin gate where required.
3. Keep the route file thin; use lazy/`ClientOnly` only for browser-only data.
4. Put list components in the domain feature or route `-components/` folder.
5. Add `data-test` to the list root, search-empty state, and primary actions.
6. Use shared `Empty` primitives unless the surface is truly interactive.
