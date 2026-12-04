---
name: paginated-list-pattern
description: >-
  Build searchable, page-number dashboard lists with usePageSearchQuery,
  SearchBox, and TSRListPagination. Use when adding or changing admin or
  dashboard lists, URL q/page search, list scaffolds, empty/pending states,
  React Query server pagination, or TanStack DB live-query paging. Do not use
  for cursor-paginated APIs.
---

# Paginated list pattern

Page-number lists only. Cursor-paginated APIs need a separate contract; do not mix the two.

File placement is `tanstack-src-layout`. Query/mutation style is `web-ui`.

Paths below are relative to `apps/web/src/`.

| Utility                       | Path                                          | Role                                                                    |
| ----------------------------- | --------------------------------------------- | ----------------------------------------------------------------------- |
| `usePageSearchQuery(routeID)` | `components/search/use-page-search-query.ts`  | Local input + debounced URL `q`; resets `page` on commit; `clearSearch` |
| `SearchBox`                   | `components/search/SearchBox.tsx`             | Controlled search; spinner while `isDebouncing`                         |
| `TSRListPagination`           | `components/pagination/TSRListPagination.tsx` | Reads `page` from route search; preserves other params                  |
| `ADMIN_LIST_PER_PAGE`         | `components/pagination/constants.ts`          | Default page size for server-paginated admin lists                      |

Pass the **file route id** (for example `"/_dashboard/admin/waitlist/"`), not the public path.

```tsx
const { inputValue, onSearchChange, isDebouncing, clearSearch } = usePageSearchQuery(
  "/_dashboard/admin/waitlist/",
);

<SearchBox
  keyword={inputValue}
  setKeyword={(value) => onSearchChange(value)}
  isDebouncing={isDebouncing}
/>

<TSRListPagination routeID="/_dashboard/admin/waitlist/" totalPages={totalPages} />
```

## Search contract

- URL search is always `q`; `validateSearch` includes `q` and a positive integer `page`.
- Debounced search commits after 400ms and clears `page`.
- `clearSearch()` clears `q` and `page` immediately.
- Filter/sort changes patch search with `Route.useNavigate()` or a small helper.
- `TSRListPagination` preserves other search params and omits `page <= 1`.
- Pagination returns nothing when `totalPages <= 1`; do not hand-roll page navigation beside it.

## Anatomy

Split a list into two pieces:

1. **List** — data, early-return states, and row rendering.
2. **Scaffold** — persistent title, search, primary action/filters, children slot, and pagination.

Pending, empty, search-empty, and loaded states share the same scaffold so dialogs stay mounted.

```tsx
function ThingList() {
  const search = Route.useSearch();
  const q = search.q ?? "";

  if (isPending) {
    return (
      <ThingListScaffold>
        <ThingPending />
      </ThingListScaffold>
    );
  }

  if (items.length === 0) {
    return (
      <ThingListScaffold totalPages={0}>
        {hasSearch ? <ThingSearchEmpty query={q.trim()} /> : <ThingEmpty />}
      </ThingListScaffold>
    );
  }

  return (
    <ThingListScaffold totalPages={pagination.totalPages}>
      <ul>{items.map(/* … */)}</ul>
    </ThingListScaffold>
  );
}

function ThingListScaffold({ children, totalPages = 0 }) {
  const { inputValue, onSearchChange, isDebouncing } = usePageSearchQuery(ROUTE_ID);

  return (
    <div className="flex min-h-full w-full flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <SearchBox
            keyword={inputValue}
            setKeyword={(value) => onSearchChange(value)}
            isDebouncing={isDebouncing}
          />
        </div>
      </div>
      {children}
      <TSRListPagination routeID={ROUTE_ID} totalPages={totalPages} />
    </div>
  );
}
```

Row-level edit/delete dialogs stay on the row. Create, bulk import, and filters belong in the scaffold. Prefer explicit pending/empty/loaded returns over nested ternaries.

## React Query: server-paginated

```tsx
const { data, isPending } = useQuery(thingsQueryOptions({ page, perPage: ADMIN_LIST_PER_PAGE, q }));
const items = data?.items ?? [];
const totalPages = data?.pagination.totalPages ?? 0;
```

Use `useQuery` plus a pending early return when the scaffold can show a pending shell. `useSuspenseQuery` is fine when the route already has a `pendingComponent` and only empty versus loaded states remain.

## TanStack DB: live query

Drive search and paging in the query builder. Feed the committed URL `q`, not the local input value. Do not `Array.filter` or `Array.slice` live-query results. Empty state uses the matching count, not the current page slice.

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
```

| Smell                                 | Prefer                                |
| ------------------------------------- | ------------------------------------- |
| Syncing input ↔ URL by hand           | `usePageSearchQuery`                  |
| Page `navigate` + `useTransition`     | `TSRListPagination`                   |
| Effects that only derive render flags | Compute during render / early returns |

## Route checklist

1. `validateSearch`: `page`, `q`, plus sort/filter enums.
2. `beforeLoad`: admin gate where required.
3. Keep the route file thin; use lazy/`ClientOnly` only for browser-only data.
4. Put list components in the domain feature or route `-components/` folder.
5. Add `data-test` to the list root, search-empty state, and primary actions.
6. Use shared `Empty` primitives unless the surface is truly interactive.

Reference: `routes/_dashboard/admin/waitlist/` (`AdminWaitlistList`, `WaitlistListBody`, route `index.tsx`).
