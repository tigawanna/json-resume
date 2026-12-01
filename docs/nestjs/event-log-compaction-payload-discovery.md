# Alternative: discover compaction from the event log

The **shipped** job still walks a bounded set of users, loads events after
`sync_squash_state.squashed_through_seq`, and checkpoints that cursor. This
note records a **valid alternative** that does not use a tracking table and
does not cycle users one by one.

Do not treat this as the current implementation. Use it if we later replace
candidate selection.

## Why it is valid here

Device collection rows mint **UUIDv7** ids. Those ids are the collection `key`
and `payload.id`. They do not collide across devices, so grouping the log by
`payload->>'id'` (or by `key`) identifies one row history.

Managed-sync **updates are full row payloads**, not patches. An insert or
update with `payload.id === key` plus numeric `createdAt` / `updatedAt` is a
replayable snapshot. After the latest such event, earlier events for that id
are superseded and can be pruned once they are older than retention.

Under those two product facts, **any payload id with more than one update**
(plus the insert) is bloat. The remaining log after a correct squash is one
snapshot per id. The next discovery pass then finds nothing. Progress is
visible in `sync_event` itself.

## Discovery query

Filter to `type = 'update'`, group by `payload->>'id'` (or
`(user_id, collection_id, key)`), and keep groups with `count(*) > 1`.
Optional safety on the same statement:

- `server_timestamp` older than retention (unless a force/cutoff override)
- `payload->>'id'` equals `key`
- `payload->>'createdAt'` and `payload->>'updatedAt'` present as numbers

Order by count descending and `LIMIT` a batch. That batch is the work queue.
No `sync_squash_state` read, and no loop over the `user` table to see who
might have expired events.

Load that id’s ordered events, run `planSquash`, delete the planned seqs.
Keep per-user advisory locks so a push and a squash do not interleave on the
same user. Two jobs should not pick the same id in the same window; a `LIMIT`
plus skip-locked or the existing user lock is enough.

## What this does not replace

Deletes still squash as tombstones; a count-of-updates query will not see a
row that is only insert + delete. Protocol `__*` collections stay pinned.
Truly partial payloads (`{ name }` with no matching `id`) must not be treated
as snapshots.

The shipped user-cursor path remains the default because it already bounds
work per user, serializes with push, and records a watermark for mixed
windows (pins, unanchored partials). Payload-count discovery is the simpler
queue when we can rely on UUIDv7 keys and full payloads only.
