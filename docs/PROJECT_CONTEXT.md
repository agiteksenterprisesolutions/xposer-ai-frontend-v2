# Xposer: frontend context

For the Xposer management team and the Claude they plan with. It describes
the tenant web app as it is in the code today: what it does, what is built,
the rules every change must follow, and how to write a Jira task the frontend
can pick up without a round of questions.

Source: repository `XPOSER-AI-FRONTEND-V2` (branch `main`), checked against
the code and the XPAI Jira board on 20 November 2026. The backend team keeps a
matching file for the API side.

---

## 1. The product in one page

Xposer is a whistle-blowing and speak-up platform for organizations in the
Gulf region. People report wrongdoing, anonymously or under their name, and
the organization's compliance staff handle those reports as cases. AI agents
help sort, summarize and route cases.

**Who uses what:**

| App | Users | Address | Code |
|---|---|---|---|
| **Tenant app** (this repo) | Reporters; an organization's staff and admins | `/{org}/…` on the app host | `xposer-frontend-v2` |
| **Super-admin panel** | Xposer's own platform admins only | separate host | `xposer-superadmin` (separate repo) |

- A **tenant** is one customer organization (for example `acme`). Every page
  of the tenant app sits under its slug: `/acme`, `/acme/staff/reports`.
- A tenant is made of **legal entities** (its companies, for example
  `acme/insurance`). Each entity can have its own reporter portal address,
  branding, posters and settings, inheriting the rest from the tenant.
- **Jurisdiction packs** (laws of a country) and **sector packs** (report types
  for insurance, banking, general corporate) are installed by the super-admin
  panel. In the tenant app they show up as settings and report types.

**Two backends, one database:**

| Service | Base path | Used by | Marked in backend guides as |
|---|---|---|---|
| W service | `https://api.xposer.ai/v2` | the tenant app | **W** |
| S service | `https://api.xposer.ai/sa` | the super-admin panel | **S** |

The live API spec for the tenant app is `https://api.xposer.ai/v2/openapi.json`.
A task for a **W** endpoint belongs to this app; a task for an **S** endpoint
belongs to the super-admin panel. The two apps never call each other's backend.

**Technology (for reference only, tasks don't need it):** React 18, Vite,
Tailwind CSS, Zustand, react-router, react-i18next. Sign-in uses the
backend's own sessions, with Firebase only for password and Google/Microsoft
sign-in.

---

## 2. The three areas of the app

### 2.1 Public pages and reporter intake (no sign-in)

| Screen | Address | What it does |
|---|---|---|
| Portal home | `/{org}` | The organization's reporting portal: branding, ways to report, track a report |
| Entity portal | `/{org}/{entity}` | The same for one legal entity, with its own branding (XPAI-226) |
| Before you report → report | `/{org}/submit-anonymous` | The "Before you report" page built from settings (XPAI-114), then a category-first report-type picker with search and suggestions (XPAI-100, 101), then the form or the AI voice/chat report |
| Report under my name | `/{org}/report-named` | Named reporting, with company sign-in (Microsoft/Google) where the tenant has set it up (XPAI-108) |
| Track a report | `/{org}/track-report` | The reporter enters their report number and code to read status and messages |
| Edit an anonymous draft | `/{org}/edit-draft/{n}` | Continue a saved anonymous draft |
| Marketing and legal | `/`, `/pricing`, `/checkout`, `/privacy`, `/terms`, `/help`, … | Public site pages |

The intake pages load nothing from third-party sites (XPAI-228). See §4.

### 2.2 Reporter account (`/{org}/reporter/…`)

For reporters who have an account: dashboard, submit a report, my reports,
report detail with version history, edit a draft, messages with the case
handler, change password.

### 2.3 Staff area (`/{org}/staff/…`)

One area for every staff member. Each page is shown only to people whose role
has the permission that page needs (§3). The sidebar groups:

| Group | Pages (address under `/{org}/staff/`) |
|---|---|
| Overview | Dashboard (`dashboard`), All Reports (`reports`), My Cases (`my-cases`), Case detail (`cases/{id}`), Messages (`messages`), Team (`team`), Analytics (`analytics`) |
| Reporting | Report Types (`report-types`, builder at `create-report-type`, `report-types/{id}`), Routing Rules (`routing-rules`), Voice Questions (`question-sets`), Voice Profile (`voice-profile`) |
| AI & Automation | AI Agents (`agents`), Workflows (`workflows`), Summarizer (`summarizer`), Knowledge Base (`agent-kb`), AI Activity (`agent-runs`) |
| Organization | User Management (`users`), Roles & Permissions (`roles`), Reporting Hierarchy (`hierarchy`), Organization Defaults (`tenant-settings`), Legal Entities (`entities`), Jurisdiction (`jurisdiction`), Reporter Sign-in (`sso`), Portal (`portal`), QR Posters (`posters`) |
| Other | Settings (`settings`), Audit Log (`audit`), My Account (`account`) |

**Case detail** is the main investigator screen. It shows the report and its
answers (sensitive answers masked unless permitted), the governing report
type, the AI summary and digest, version history, routing flags with "why is
this case here?", status, priority and assignment, and messages (to the
reporter and internal notes).

---

## 3. Permissions, not roles

Organizations define their own roles (XPAI-8). A role is just a name with a
list of permissions, and organizations rename and add roles. So the app
**never** checks a role name; every screen, button and field checks a
**permission** from the signed-in user's profile.

**When writing a task, say which permission a feature needs, never which role.**
"Users with `report:manage` can reassign a case", not "Compliance officers can
reassign a case". If a new permission is needed, the task must say so, and the
backend must add it first.

The permissions the app knows today:

| Area | Permissions |
|---|---|
| Reports | `report:create`, `report:read_own`, `report:read_all`, `report:read_assigned`, `report:read_subordinates`, `report:update_all`, `report:manage`, `report:read_confidential`, `report:read_restricted`, `report:read_sensitive` |
| Messages | `message:create`, `message:read_own`, `message:read_internal` |
| Users | `user:read_me`, `user:read_all`, `user:create`, `user:update`, `user:delete`, `user:manage_roles`, `user:reset_password` |
| Roles | `role:manage` |
| Report types | `report_type:read`, `report_type:manage` |
| Hierarchy | `org_hierarchy:read`, `org_hierarchy:manage` |
| AI agents | `agent:read`, `agent:manage`, `agent:kb_read`, `agent:summary_read` |
| Voice profile | `voice_profile:read`, `voice_profile:manage` |
| Entities and tenant | `entity:read`, `entity:manage`, `entity:manage_own` (entity admin, XPAI-232), `tenant:manage`, `portal:manage` |
| Routing and sign-in | `routing:manage`, `sso:manage` |
| Organization | `organization:read`, `system:stats` |

The one fixed role is the **entity admin** (XPAI-232): it manages one legal
entity and sees only that entity's cases.

---

## 4. Rules every frontend change follows

These apply to every task automatically. A task doesn't have to repeat them,
but it must not ask for something that breaks them.

1. **English and Arabic.** Every screen exists in both languages, and Arabic
   is laid out right to left. A task that adds or changes visible text should
   give the English text; Arabic is drafted by the frontend and needs a human
   review before release, especially legal and anonymity wording. Content
   that people write (report types, questions, pack text, messages) is shown
   as written, not translated.
2. **Accessibility: WCAG 2.2 AA.** Keyboard use, screen readers, colour
   contrast in light and dark themes, labelled fields, 24 px click targets.
3. **Reporter privacy (XPAI-228).** The public intake pages load nothing from
   any host except our own site and the API: no analytics, trackers, external
   fonts, embedded videos, maps or chat widgets. A task that wants any of
   these on an intake page needs a privacy decision first.
4. **Permissions decide what people see** (§3).
5. **Phone-sized screens.** Reporter pages must work at 375 px wide.
6. **Light and dark theme.** Every screen works in both.
7. **The backend enforces, the frontend explains.** Hiding a button is a
   courtesy; the API refuses anything not permitted. The frontend's job is to
   show clear messages for every error the API returns.

---

## 5. What is built, partly built, and not built

Jira statuses on the XPAI board run: To Do → In Progress (person) → Done by
(person) → Testing → To be Tested → Done. "To be Tested" below means the code is
in `main` and waiting for QA.

### 5.1 Built in the frontend

| Jira | Feature | Board status |
|---|---|---|
| XPAI-8 (epic) | Organization-defined roles and permissions; one staff area | Epic open; frontend built |
| XPAI-9 (epic) | People directory, reporting hierarchy, logins from directory entries, HR sync screen | Epic open; frontend built |
| XPAI-11 (epic) | Report type governance shown on cases | Epic open; frontend built |
| XPAI-12 (epic) | AI agents, workflows (visual editor), summarizer, knowledge base, AI activity | Epic open; frontend built |
| XPAI-93, 102, 104 | Report type versions, editing drafts, Draft/Approved/Active/Retired | To be Tested / Testing |
| XPAI-100, 101 | Report-type picker: categories, search, up to three AI suggestions | To be Tested / Done |
| XPAI-106 | Routing rules, case flags, "why is this case here?" | To be Tested |
| XPAI-108 | Company sign-in (Microsoft/Google) for named reporters | To be Tested |
| XPAI-111, 229 | Accessibility (WCAG 2.2 AA), including Arabic | To be Tested |
| XPAI-114 | "Before you report" page | To be Tested |
| XPAI-115 | Evidence upload at submission | Done |
| XPAI-109 | Conversational AI / voice report | Done |
| XPAI-218 (part) | Full English and Arabic for reporter, staff and admin screens | To Do on the board; frontend built |
| XPAI-222, 223 | Legal entities; tenant defaults inherited and overridden per entity | To be Tested |
| XPAI-224 | Dated jurisdiction and calendar pack history per entity and tenant | To be Tested |
| XPAI-225 | Case entity set from the portal address, by AI or staff, never asked of the reporter | To be Tested |
| XPAI-226, 227 | Entity portal addresses, branding, QR posters (A4/A3, print, English/Arabic) | To be Tested |
| XPAI-228 | No third-party requests on intake pages; automated check | To be Tested |
| XPAI-232 | Entity admin role | To be Tested |

### 5.2 Partly built

| Jira | What's there | What's missing |
|---|---|---|
| XPAI-99 | Forms render right to left in Arabic; option keys are stored | Question text isn't chosen per language yet: needs bilingual question text from the API |
| XPAI-110 | Reporter pages work on phones | No installable app (PWA manifest, offline service worker) |
| XPAI-230 | Backend work in progress | Frontend for shared sections waits on the API |

### 5.3 Not built yet (frontend work will be needed)

All still To Do on the board. Most need backend work first.

- **Intake channels (XPAI-68):** phone, email, WhatsApp, manual entry of post or in-person reports (XPAI-119 needs a staff screen).
- **Anonymity and protection (XPAI-69):** named / confidential / anonymous modes (XPAI-123), unrecoverable follow-up codes (124), two-way messaging with translation (125), retaliation flags (129), check-in reminders (130), identifying-phrase warnings (132).
- **AI case help (XPAI-70, 71):** severity and bilingual summary (134), duplicate suggestions (135), investigator assistance (137), accept/edit/reject on every AI suggestion (139), the reporter's AI notice (143).
- **Routing and SLAs (XPAI-72):** exclude a named user from a case (153), tier rules (155), SLA clocks and escalation (157), regulatory flags (158), transfer between entities (160).
- **Case management (XPAI-73):** fixed state machine (161), tasks and privileged notes (162), evidence locker (163), redaction (164), interviews (165), findings and outcome (166), linked cases (167), case pack export (168).
- **Disclosures (XPAI-74), Board packs and analytics (XPAI-75), integrations (XPAI-76).**
- **Administration (XPAI-79):** setup wizard (209), notification and letter templates (211), four-eyes approval (212), test mode (213).
- **Staff experience (XPAI-81):** one case workspace with translation, AI suggestions, timeline and tasks (219), bulk actions (220), tablet layout (221).

---

## 6. What the frontend needs from the backend

The frontend can only show what the W API returns. Before a frontend task
starts, its endpoints must exist in `https://api.xposer.ai/v2/openapi.json`, or
a linked backend task must deliver them.

Open requests from the frontend to the backend are kept in the repo under
`docs/backend-requests/`:

| Request | About |
|---|---|
| `edge-security-headers.md` | Security headers at the edge; voice host region; attachment downloads through the API (XPAI-228) |
| `portal.md` | Reserved entity slugs and portal fields (XPAI-226/227) |
| `reporter-picker-deflection.md` | Deflection exits, faster report-type list, date filter on reports |
| `report-types-search.md` | Search on the report-types list |

Error messages from the API are still English only; Arabic error text needs
backend support (requests already send the user's language).

---

## 7. How to write a frontend task in Jira

The frontend developer works with Claude Code in the repository. A task is
picked up fastest when it says **what the user can do, where, with which
permission, using which API**, and how to tell it's done. Code details
(component names, libraries) aren't needed; the screen and behaviour are.

### 7.1 Before writing the task

1. **Check §5.** If the feature is already built, write a change to it, not a
   new feature, and name the existing screen.
2. **Decide the app.** Reporters, staff or organization admins → this app
   (**W**). Xposer platform admins creating tenants or packs → super-admin
   panel (**S**). Say which in the title.
3. **Split backend and frontend.** If the API doesn't exist yet, create a
   backend task first and link the frontend task to it as "is blocked by".
   One frontend task per screen or behaviour is ideal; a story larger than
   about three screens should be split.
4. **Use permissions, not roles** (§3).

### 7.2 The template

Copy this into the Jira description. Leave out sections that don't apply,
but keep the headings in this order.

```
Title: [W] <Area>: <what the user can do>
  e.g. "[W] Case detail: reassign a case to another investigator"

Parent epic: XPAI-__
Blocked by (backend): XPAI-__   (or "none: the API exists")

## Who and why
As <who, described by permission: "a user with report:manage">,
I want <what>, so that <outcome>.

## Where
Screen: <name from §2, e.g. Staff → Case detail>
Address: /{org}/staff/cases/{id}
New screen? <no | yes: its name, its sidebar group and its address>

## Behaviour
1. <step by step, from the user's side>
2. ...
Rules:
- <validation, limits, defaults>
- <what happens on save, what the user sees after>

## Permissions
- See it: <permission>
- Change it: <permission>
- Without permission: <hidden | shown read-only | message>

## API (W service, /v2)
- <METHOD> <path>   e.g. PATCH /reports/{report_number}/assign
  Request: <fields that matter>
  Response: <fields the screen shows>
  Errors to explain: <error code → what the user should be told>
    e.g. not_assignable → "This person can't take cases for this entity."

## States
- Loading: <skeleton | spinner | n/a>
- Empty: <the message when there is nothing>
- Error: <what the user sees and can do>

## Text (English)
<every new visible label, message, button and hint, exactly as wanted>
Arabic: drafted by the frontend, reviewed by <name> | supplied below

## Privacy and protection
<only if it touches reporters, anonymity, sensitive answers or the intake
pages: what must never be shown, logged or sent elsewhere>

## Out of scope
- <what this task deliberately does not do>

## Acceptance criteria
- [ ] <checkable statement, one per line>
- [ ] Works in English and Arabic (right to left), light and dark theme
- [ ] Keyboard and screen-reader usable (WCAG 2.2 AA)
- [ ] Users without the permission can't see or use it
- [ ] <for reporter pages> works on a 375 px wide phone screen

## Test data
Tenant slug: <e.g. v2-test>   Entity slug: <if relevant>
Test accounts: shared separately, never written in Jira.

## Design
<screenshot, sketch or "follow the existing <screen> layout">
```

### 7.3 A worked example

```
Title: [W] Case detail: add an internal note from the case page

Parent epic: XPAI-73
Blocked by (backend): XPAI-162 (tasks and privileged notes API)

## Who and why
As a user with message:read_internal, I want to add an internal note on
a case, so that other investigators see my reasoning without the reporter
seeing it.

## Where
Screen: Staff → Case detail, the Messages panel
Address: /{org}/staff/cases/{id}
New screen? no

## Behaviour
1. Below the reporter conversation there is a tab "Internal notes".
2. The user writes a note (up to 5,000 characters) and selects Add note.
3. The note appears at the top of the list with their name and the time.
Rules:
- Notes can't be edited or deleted, only added.
- A note marked "privileged" is shown only to users with
  report:read_restricted.

## Permissions
- See notes: message:read_internal
- Add a note: message:read_internal
- Without permission: the tab isn't shown

## API (W service, /v2)
- GET /reports/{report_number}/notes → items[]: id, body, author_name,
  created_at, privileged
- POST /reports/{report_number}/notes  { body, privileged }
  Errors to explain: note_too_long → "Notes can be up to 5,000 characters."

## States
- Empty: "No internal notes yet. Notes are never shown to the reporter."
- Error: keep the typed text, show the error under the field

## Text (English)
Tab: "Internal notes" · Button: "Add note" · Checkbox: "Privileged"
Hint: "Never shown to the reporter."

## Privacy and protection
Notes must never appear on the reporter's track page or in reporter emails.

## Out of scope
- Editing or deleting notes; attachments on notes.

## Acceptance criteria
- [ ] A user with message:read_internal can add a note and sees it at once
- [ ] Privileged notes are hidden from users without report:read_restricted
- [ ] The reporter's track page never shows notes
- [ ] English and Arabic, light and dark, keyboard usable

## Test data
Tenant slug: v2-test
```

(The endpoint paths in this example are illustrative; a real task names the
paths from the live API spec or the linked backend task.)

### 7.4 Things that slow a task down

- No API named, or an API that doesn't exist yet and no linked backend task.
- A role name ("compliance officers") instead of a permission.
- "Improve the case page" without the behaviour that should change.
- Asking for a feature that §5 lists as built, without naming what to change.
- Mixing tenant-app (W) and super-admin (S) work in one task.
- Visible text left for the developer to invent, for legal or anonymity wording.
- Credentials, real reporter data or personal details in the task.

### 7.5 What "done" means for the frontend

A frontend task moves to "To be Tested" when:

- the build passes and the English/Arabic text check passes;
- it has been tried in the browser in English and Arabic, light and dark theme,
  and, for reporter pages, on a phone-sized screen;
- the intake-page privacy check passes, if the task touched an intake page;
- the commit message names the Jira key, for example
  `feat(cases): internal notes (XPAI-162)`.

---

## 8. Keeping this file current

This file lives in the repository at `docs/PROJECT_CONTEXT.md` and is updated
with the code: after a sprint's frontend work, §5 is updated in the same
commit. If the Claude Project syncs from GitHub, re-sync it after each update;
otherwise upload the new version.
