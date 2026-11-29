# Paginated list pattern

Build searchable, page-number-based dashboard lists with the shared utilities.
Cursor-paginated APIs need a separate cursor contract; do not mix the two.

- [Anatomy and states](anatomy.md)
- [Data sources and route checklist](data-sources.md)

## Shared utilities

Paths are relative to `apps/web/src/`.

| Utility                       | Path                                          | Role                                                                            |
| ----------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------- |
| `usePageSearchQuery(routeID)` | `components/search/use-page-search-query.ts`  | Local input + debounced URL `q`; resets `page` on commit; exposes `clearSearch` |
| `SearchBox`                   | `components/search/SearchBox.tsx`             | Controlled search input; shows spinner while `isDebouncing`                     |
| `TSRListPagination`           | `components/pagination/TSRListPagination.tsx` | Reads `page` from route search and preserves other params                       |
| `ADMIN_LIST_PER_PAGE`         | `components/pagination/constants.ts`          | Default page size for server-paginated admin lists                              |

Always pass the **file route id** (for example,
`"/_dashboard/admin/waitlist/"`), not the public path.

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

## Search and pagination contract

- URL search is always `q`; `validateSearch` includes `q` and a positive integer
  `page`.
- Debounced search commits after 400ms and clears `page`.
- `clearSearch()` clears `q` and `page` immediately.
- Filter/sort changes patch search with `Route.useNavigate()` or a small helper.
- `TSRListPagination` preserves other search params and omits `page <= 1`.
- Pagination returns nothing when `totalPages <= 1`; do not hand-roll page
  navigation beside it.

## Reference implementation

- `apps/web/src/routes/_dashboard/admin/waitlist/-components/AdminWaitlistList.tsx`
  — search, query, and page chrome.
- `apps/web/src/routes/_dashboard/admin/waitlist/-components/WaitlistListBody.tsx`
  — pending, empty, and loaded states.
- `apps/web/src/routes/_dashboard/admin/waitlist/index.tsx` — route entry.
