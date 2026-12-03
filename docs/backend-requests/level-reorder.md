# Backend request: reorder hierarchy levels in one call

**Service:** W (`/v2`)
**Requested by:** Frontend (tenant app)
**Date:** 3 December 2026
**Blocks:** XPAI-247 (story XPAI-51)
**Type:** Additive. One new endpoint. Nothing existing changes shape.
**Size (our guess):** Small

## Why

XPAI-247 asks for the Levels page to reorder levels by drag-and-drop, with the
new order saved in **one API call**.

Today there is no way to do that. The only way to change a level's place is
`PUT /v2/org-hierarchy/levels/{level_id}` with a new `rank`, one level at a
time. Moving one level in a ladder of ten can change the rank of every level
in between, so the frontend sends up to ten PUTs in a row.

If one of those fails halfway (network drop, a validation error, someone else
editing at the same time), the ladder is left partly reordered: some levels
have their new rank, some still have the old one. Escalation reads this
order, so a half-saved ladder can send a report to the wrong level until
someone notices and fixes it.

One call that saves the whole order in a single transaction removes that
risk.

## What we're asking for

### `PUT /v2/org-hierarchy/levels/order`

**Permission:** `org_hierarchy:manage` (the same as editing a level).

**Request body:** every level of the organization, most senior first.

```json
{
  "order": ["lvl_ceo", "lvl_director", "lvl_manager", "lvl_officer"]
}
```

- `order` holds level IDs (the `id` from `GET /v2/org-hierarchy/levels`).
- It must list **every** level of the organization exactly once, inactive
  levels included. An inactive level keeps a place in the ladder, so it
  comes back in the right spot if it's reactivated.

**What the server does**

1. Checks that `order` is exactly the organization's current set of levels:
   no missing IDs, no unknown IDs, no duplicates.
2. Gives each level a new `rank` from its position, most senior highest. We
   suggest steps of 10 (`40, 30, 20, 10` for four levels), which is what the
   frontend writes today, so a level can later be slotted between two others
   without renumbering. Any scheme is fine, as long as the order holds.
3. Runs the same checks a single rank change runs (see "Conflicts" below).
4. Saves all ranks in **one transaction**: either every rank changes or none
   do.
5. Writes **one** audit entry for the reorder, with the order before and
   after. One entry per level would also do.

**Response `200`:** the full level list in the new order, in the same shape
as `GET /v2/org-hierarchy/levels`, including the derived `roles`. The frontend
replaces its list with this, so it needs no second fetch.

If the order sent is the same as the current one, return `200` with the list
and change nothing.

## Errors

Please use the same structured `detail` as the other hierarchy errors
(`{ code, message, ... }`), so the frontend can show them in English and
Arabic.

| Status | `detail.code` | When | Extra fields |
|---|---|---|---|
| 409 | `levels_changed` | `order` doesn't match the current set of levels: a level was added or deleted since the page loaded, or an ID is unknown or repeated | `missing: [id]`, `unknown: [id]`, `duplicates: [id]` |
| 422 | `reorder_conflict` | The new order breaks a hierarchy rule (see below) | `conflicts: [...]`, one per problem |
| 403 | | No `org_hierarchy:manage` | |

On `levels_changed` the frontend reloads the list and asks the admin to try
again. That's also the protection against two admins reordering at the same
time: whoever saves second gets either the latest order or a 409. We don't
need a version number for this.

## Conflicts

A single rank change today may already be refused for some orders. The bulk
call should refuse **the same** orders, and list everything that's wrong at
once rather than stopping at the first problem.

The case we know of is a manager ending up at or below the person who reports
to them. That's the `manager_not_above` rule the member form already shows.
For each conflict, please return enough for the frontend to name the people:

```json
{
  "code": "reorder_conflict",
  "message": "This order would put 2 managers at or below the people who report to them.",
  "conflicts": [
    {
      "code": "manager_not_above",
      "member": { "id": "m_12", "name": "Sara Khan", "level_code": "manager" },
      "manager": { "id": "m_3", "name": "Omar Ali", "level_code": "officer" }
    }
  ]
}
```

If the single rank change has other checks we don't know about, the same
applies: same rule, same `code`, collected into `conflicts`.

If today's `PUT /levels/{id}` does **not** check these rules for a rank
change, please tell us. Then we'd like to agree whether the bulk call should
(we think it should).

## How we'll know it's done

1. The endpoint is in `openapi.json` with a request and a response schema.
2. Reordering four levels returns `200` with the new order, and
   `GET /v2/org-hierarchy/levels` returns the same order afterwards.
3. Sending a list with a level missing, an unknown ID or a repeated ID returns
   `409 levels_changed`, and no rank has changed.
4. An order that puts a manager below their report returns
   `422 reorder_conflict` naming both people, and no rank has changed.
5. A user without `org_hierarchy:manage` gets `403`.
6. The reorder appears in the audit log.

## What the frontend does meanwhile

The Levels page is built: levels are dragged (or moved with the up/down
arrows, the keyboard alternative) into a **draft order**, and nothing is sent
until the admin clicks **Save order**. Cancel discards the draft, and leaving
with unsaved changes asks first. So the server gets **one save per
rearrangement**, never one per drag.

The page already calls `PUT /v2/org-hierarchy/levels/order` with the body
above, and already handles `409 levels_changed` and `422 reorder_conflict` as
described here.

Until the endpoint exists, that request lands on `PUT /levels/{level_id}` and
fails as an unknown level (404, 405, or FastAPI's 422 with a list `detail`).
The page then falls back to writing the ranks one level at a time, and reloads
the list if any of those fail. **When the endpoint goes live, nothing changes
on the frontend.** Please keep the two error shapes above distinct from
FastAPI's validation error (a `detail` object with a `code`, not a list), as
the frontend tells them apart that way.
