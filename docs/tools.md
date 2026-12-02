# Tools

[Back to README](../README.md)

| Tool                 | What it returns                                 | Inputs                               |
| -------------------- | ----------------------------------------------- | ------------------------------------ |
| `list_schools`       | Matching IDs and names from a bundled directory | Optional `query`                     |
| `list_halls`         | Matching rooms in one school                    | `school_id`, optional `query`        |
| `get_room_details`   | Room name, address, timezone, and fetch time    | `school_id`, `room_id`               |
| `get_room_status`    | Machines and current counts by type and state   | `school_id`, `room_id`               |
| `get_machine_status` | One machine from a room's current response      | `school_id`, `room_id`, `machine_id` |
| `compare_rooms`      | Counts and freshness for two to five rooms      | `school_id`, `room_ids`              |

All tools are read-only. To resolve a user request, search schools first, search halls within the chosen school, then obtain room or machine status. Hall search is case-insensitive substring matching; similarly named or multiple floor rooms should be disambiguated. `compare_rooms` reports an error per failed room instead of suppressing it.

Example calls:

```json
{ "school_id": "umass", "query": "sycamore" }
```

```json
{ "school_id": "umass", "room_id": "loc_138f9d" }
```

Responses include structured JSON and serialized JSON text for clients that only support text. The upstream request is cached for 30 seconds per school and endpoint; `fetchedAt` is the time the upstream response was actually received, including when served from cache. `receivedAt` is the upstream's individual machine report time, which may be much older. Remaining seconds are the upstream value at fetch time, not a running timer.

`reported_available`, `possibly_available`, `in_use`, `cycle_complete`, `unavailable`, and `unknown` categorize upstream labels. These are not guarantees of physical availability: a completed machine may contain laundry, and an apparently ready machine might be stale or occupied. Unknown and missing fields are retained as unknown rather than assumed ready. Counts by type classify combination machines separately; overall washer/dryer totals reflect the upstream flags.

The school directory is bundled and may be incomplete. The server does not collect history or calculate best times. Its author's collector is separate and is not exposed or bundled.
