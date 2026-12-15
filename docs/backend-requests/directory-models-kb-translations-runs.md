# Backend requests: directory filters, model list, knowledge-base indexing, bilingual questions, run schema

**Service:** W (`/v2`)
**Requested by:** Frontend (tenant app)
**Date:** 1 December 2026
**Blocks:** XPAI-248, XPAI-249 (XPAI-51); XPAI-263 (XPAI-55); XPAI-265 (XPAI-55); XPAI-99; XPAI-262 (XPAI-55)
**Type:** Additive in every case. New optional query parameters, new response fields and one new endpoint. Nothing existing changes shape.

The frontend side of each story is built as far as the current API allows.
Each section below says what's missing, what we propose, and how we'll know
it's done. Field and parameter names are suggestions: any name works, as
long as it ends up in `openapi.json`.

| # | Request | Story | Size (our guess) |
|---|---|---|---|
| 1 | Role, department and unplaced filters on the directory | XPAI-248, XPAI-249 | Small |
| 2 | A list of models agents can use | XPAI-263 | Small |
| 3 | When a knowledge-base document was indexed, and whether it needs re-indexing | XPAI-265 | Small to medium |
| 4 | Question text in English and Arabic | XPAI-99 | Medium |
| 5 | Document the agent-run response in the spec | XPAI-262 | Small |

Section 6 records one item we looked at and are **not** asking to change.

---

## 1. Directory filters: role, department, unplaced

**Endpoint:** `GET /v2/org-hierarchy/members`
**Stories:** XPAI-248 (directory filters), XPAI-249 (org chart drill-down)

### Why

- The directory screen can filter by level and search text, but not by role or
  department, which XPAI-248 asks for. Filtering in the browser only covers the
  page already loaded, so it would give wrong results.
- The org chart shows `unplaced_members` (from `GET /org-hierarchy/chart`) as
  the number to drive to zero. XPAI-249 asks for that counter to open a list of
  exactly those people. Today it can only open the whole directory.

`GET /v2/users/` already filters by `role` and `level_code`; this brings the
directory into line.

### The change

```
GET /v2/org-hierarchy/members?role_code=officer&department=Finance&page=1&page_size=50
GET /v2/org-hierarchy/members?unplaced=true
```

| Parameter | Type | Notes |
|---|---|---|
| `role_code` | string, repeatable | **New.** Members holding this role. Repeat it (`?role_code=a&role_code=b`) to match any of several. |
| `department` | string | **New.** Exact match, case-insensitive. |
| `unplaced` | boolean | **New.** `true` returns exactly the people counted by `unplaced_members` in `GET /org-hierarchy/chart`, so the counter and the list always agree. |
| `level_code`, `search`, `active_only`, `page`, `page_size` | | Unchanged. |

All filters combine with each other and are applied **before paging**, so
`items`, `total` and `total_pages` describe the filtered set. Visibility stays
as today: the same people the caller may see.

For the department filter's options, one of:

- **Preferred:** `GET /v2/org-hierarchy/departments` returning
  `[{"department": "Finance", "count": 12}, …]`, sorted by name, counting only
  people the caller may see; or
- a `departments` array on the existing `GET /org-hierarchy/coverage` response.

### Done when

- [ ] Each new parameter filters before paging, and `total` reflects it.
- [ ] `?unplaced=true` returns the same number of people as `unplaced_members`.
- [ ] Department options are available from one call.
- [ ] All of it is in `openapi.json`.

---

## 2. A list of models agents can use

**Endpoint:** new, e.g. `GET /v2/org-agents/models`
**Story:** XPAI-263 (agent form)

### Why

The agent form's model field is free text today, because the API has no list.
An admin has to know the exact model ID; a typo or a retired model saves
fine and only fails when an agent next runs on a report. The model also has
to be one allowed in the tenant's region (XPAI-149: AI runs only in the
tenant's country), which a text box can't show.

### What we'll build once it exists

A dropdown with:

1. **Service default** (no model set), first;
2. the models from this endpoint;
3. **Other…**, which reveals a text box for an exact model ID, for a model
   newly supported before the list includes it.

So the list is the normal path, and free text stays available as an escape
hatch.

### The change

```
GET /v2/org-agents/models        Access: agent:read
```

```json
{
  "default": "provider-model-a",
  "allow_custom": true,
  "models": [
    {
      "id": "provider-model-a",
      "label": "Model A (balanced)",
      "provider": "…",
      "region": "UAE",
      "supports_temperature": true,
      "max_temperature": 2.0,
      "deprecated": false
    }
  ]
}
```

| Field | Notes |
|---|---|
| `default` | The model an agent with no `model_name` uses, so the form can say which. |
| `allow_custom` | Whether **Other…** is offered. `false` hides it, for tenants that must stay on the approved list. |
| `models[]` | Only models this tenant may use (its region, its plan). |
| `supports_temperature`, `max_temperature` | The temperature slider follows these. Today it assumes 0 to 2, from `OrgAgentCreate`. |
| `deprecated` | Still accepted for agents that have it, but shown as "being retired" and not offered for new agents. |

**Validation on save** (`POST`/`PUT /org-agents/`): refuse a `model_name` that
isn't in the list when `allow_custom` is false, with a 422 naming the field.
When `allow_custom` is true, accept any value as today.

### Done when

- [ ] The endpoint returns the tenant's allowed models, the default and `allow_custom`.
- [ ] Saving an unknown model is refused when `allow_custom` is false.
- [ ] Documented in `openapi.json`.

---

## 3. Knowledge base: when a document was indexed, and whether it needs re-indexing

**Endpoint:** `GET /v2/agent-kb/documents` (response fields only)
**Story:** XPAI-265 (knowledge-base screen)

### Why

XPAI-265 asks the screen to show when each document was indexed, and a
**Stale** badge when the index no longer matches the document. Today a document
reports `status`, `stale_roles` and `orphaned`. Those cover stale *agent
assignments*, which the screen already shows, but not the *index* itself.

We don't know whether a document's content can change after upload. If it
can't, the index can still fall behind when the embedding model or the
chunking rules change, and that's the case this field is for.

### The change

New fields on each document:

```json
{
  "indexed_at": "2026-11-20T09:14:00Z",
  "index_version": 3,
  "needs_reindex": true,
  "reindex_reason": "The embedding model has changed since this document was indexed."
}
```

| Field | Notes |
|---|---|
| `indexed_at` | When ingestion last finished. `null` while still queued or processing. |
| `index_version` | The embedding/chunking version used. Optional if `needs_reindex` covers it. |
| `needs_reindex` | `true` when the index no longer matches the document or the current pipeline. |
| `reindex_reason` | One sentence for the badge's tooltip. |

If re-indexing is something an admin should be able to start, a
`POST /v2/agent-kb/documents/{id}/reindex` would let the badge offer a fix.
That part is optional.

### Done when

- [ ] Each document carries `indexed_at` and `needs_reindex` (with a reason).
- [ ] Documented in `openapi.json`.

---

## 4. Question text in English and Arabic

**Endpoints:** the report-type endpoints (`GET/POST/PUT/PATCH /v2/report-types/…`,
`GET /v2/report-types/{id}/versions/{n}`), the import template, and the
sector-pack definitions that use the same body
**Story:** XPAI-99 (render forms bilingually)

### Why

The whole interface is in English and Arabic, and option *values* are already
stored as keys. But a question has a single `label` (likewise `help_text`,
`placeholder`, option labels, section `title` and `description`). So an Arabic
reporter sees the form's chrome in Arabic and the questions in whatever
language the admin typed. XPAI-99 asks for both.

### The change (proposal)

Keep today's fields as the default text, and add an optional `translations`
object at each level that has text:

```json
{
  "name": "incident_description",
  "type": "select",
  "label": "What happened?",
  "help_text": "Describe the issue in your own words.",
  "placeholder": null,
  "options": ["fraud", "harassment"],
  "translations": {
    "ar": {
      "label": "ماذا حدث؟",
      "help_text": "صف المشكلة بكلماتك.",
      "placeholder": null,
      "options": { "fraud": "احتيال", "harassment": "تحرش" }
    }
  }
}
```

and on a section:

```json
{ "section_key": "details", "title": "Details", "description": null,
  "translations": { "ar": { "title": "التفاصيل", "description": null } } }
```

Rules:

- `translations` is optional everywhere. Without it, every reader falls back
  to the default text, so nothing existing breaks.
- Option **values** never change with the language; only their display labels do.
- A translated text change is a form change: it saves a **new version**, so a
  filed report keeps showing the wording it was filed with (XPAI-93).
- Return the full object to the report-type editor (it edits both languages).
  The reporter-facing reads can return it as well; the frontend picks the
  language. Choosing by `Accept-Language` server-side also works, but then the
  editor needs a way to get both.
- The import template gets matching Arabic columns, and export round-trips them.
- The voice and chat intake should use the Arabic text when the conversation is in Arabic.

### Done when

- [ ] Questions, options and sections accept and return `translations.ar`.
- [ ] Translations are versioned like the rest of the form.
- [ ] Import and export carry them.
- [ ] Documented in `openapi.json`.

---

## 5. Document the agent-run response

**Endpoints:** `GET /v2/agent-runs/` and `GET /v2/agent-runs/{report_id}`
**Story:** XPAI-262 (run history)

### Why

The run history screen now shows each run's state and its stage log. Neither
response has a schema in `openapi.json`, and the test tenant has no runs, so we
built it from the backend handbook's enums and had to guess field names. Please
add the response schemas, or confirm the names below.

### What the frontend reads today

Run (list and detail):

| Field | Values |
|---|---|
| `status` | `completed` · `awaiting_human` · `error` · `halted_visit_budget` (the handbook's `RunStatus`). If absent, we derive it from the last stage's `outcome`. |
| `workflow` | `{ "name", "version", "max_stage_visits" }`. `max_stage_visits` names the limit when a run stops on it. |
| `stage_log[]` | One entry per stage run, oldest first. |

Stage-log entry:

| Field | Notes |
|---|---|
| `stage` | Stage key (documented). |
| `name` | Display name, if different from the key. |
| `executor_type` | `agent` or `human`. |
| `agent_code` / `role_code` | Who ran it. |
| `outcome` | `ran` · `paused` · `skipped` · `error` · `halted` (documented), plus `no_digest`. |
| `decision` | The verdict returned. |
| `detail` | A sentence about what happened (documented). |
| `error` | Error text when `outcome` is `error`. |
| `output` | What the stage produced, if anything short enough to show. |
| `visit` | Which visit of this stage this was (1, 2, 3…). |
| `started_at`, `finished_at` | Times. |

**"No run yet":** XPAI-262 refers to a `no_run_yet` response. Today a report
with no run returns **404**, which is the same answer as a report the caller
can't open. We handle both, but a distinct answer would let the screen say
"The agents haven't run on this report yet" without hedging. For example: a
200 with `{"no_run_yet": true}` for a report the caller can open.

### Done when

- [ ] Both responses have schemas in `openapi.json` (or the names above are confirmed).
- [ ] A report the caller can open, with no run, returns a distinct `no_run_yet` answer.

---

## 6. Looked at, not requested: attachment downloads (XPAI-228)

`GET /v2/reports/{n}/attachments/{key}` returns a one-hour presigned link to
Cloudflare R2. The XPAI-228 write-up had suggested downloading through our API
instead. We're keeping the current approach:

- XPAI-228's rule is that intake pages **load** nothing from other hosts. A
  download only happens when someone clicks a file, so the rule still holds.
- Streaming every file through the API would put all download traffic on the
  API servers, for little gain.
- The links already expire after an hour.

Two things remain worth knowing, with nothing to build now:

- If the edge Content-Security-Policy (see `edge-security-headers.md`) is
  applied, the R2 download host must be allowed for downloads to keep working.
- Where the R2 bucket is located is a data-residency question for XPAI-77, not
  a frontend one.
