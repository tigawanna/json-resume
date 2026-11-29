# List anatomy and states

Split a list into two pieces:

1. **List** — data, early-return states, and row rendering.
2. **Scaffold** — persistent title, search, primary action/filters, children slot,
   and pagination.

```text
┌─────────────────────────────────────────┐
│ Scaffold                                │
│  title + description                     │
│  [SearchBox]  [FiltersDialog?] [CTA?]   │
│  ┌───────────────────────────────────┐  │
│  │ children (pending / empty / list) │  │
│  └───────────────────────────────────┘  │
│  TSRListPagination                      │
└─────────────────────────────────────────┘
```

Pending, empty, search-empty, and loaded states share the same scaffold. This
keeps dialogs mounted and avoids duplicating page chrome.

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
```

## Scaffold owns page-level controls

```tsx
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
        {/* Filters and create/import dialogs live here. */}
      </div>
      {children}
      <TSRListPagination routeID={ROUTE_ID} totalPages={totalPages} />
    </div>
  );
}
```

Row-level edit/delete dialogs stay on the row. Create, bulk import, and filters
belong in the scaffold.

## Early returns over nested ternaries

Prefer explicit pending, empty, and loaded returns. Extract small presentational
empty states instead of nesting long JSX conditionals.
