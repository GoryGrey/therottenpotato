# Manufacturer outreach (private workflow, v0.7.0)

The Rotten Potato does not contact manufacturers. This workflow is a private
address book in the editorial studio so that when the owner decides to make
contact, the record, the disclosure state and the exact message are honest and
consistent. **Nothing in this feature sends email, opens a mail client or
contacts a company.** There is no provider, no queue and no send button.

No manufacturer has been contacted through this platform. No contact data is
seeded in the repository. No readership figures, partnerships, review units or
endorsements are invented anywhere in the studio or the templates.

## What exists

| Piece | Where |
| --- | --- |
| Data model, validation, status workflow, template renderer and claim linter | `src/lib/outreach.ts` |
| Plain-text templates for four segments | `data/outreach-templates.ts` |
| Private studio pages | `src/views/admin-outreach.ts` |
| Studio routes: `/admin/outreach`, `/admin/outreach/:id`, status and delete POSTs | `src/routes/admin-outreach.ts` |
| Table definition | `src/lib/schema.ts` (`SCHEMA_SQL` and `OUTREACH_SQL`) |
| SQL mirror | `migrations/0006_outreach.sql` |
| Tests (19) | `src/lib/outreach.test.ts` |

## Access and privacy

- Every path under `/admin/outreach` requires the **editor** role or the owner.
- Anonymous requests redirect to `/login`; signed-in members get `403`.
- Every mutation passes the standard `checkMutation()` guard: authenticated
  role, same-origin check and a session-bound CSRF token.
- Deleting a record is **owner-only**.
- Every create, update, status change and delete writes an `audit_log` row
  (`outreach.create`, `outreach.update`, `outreach.status`,
  `outreach.delete`).
- The `outreach_prospects` table is private. No public page, feed, sitemap or
  API reads it, and `ensureSchema()` creates it without seeding rows.

## Data model: `outreach_prospects`

| Column | Notes |
| --- | --- |
| `id` | UUID |
| `company_name` | Required, 2–120 characters, one line |
| `website` | Optional public `http(s)` URL; private hosts and credentials are refused |
| `segment` | `budget_hardware`, `mini_pc`, `accessories`, `emerging_tech`, `other` |
| `contact_name`, `contact_email` | Optional. Only enter what you are allowed to keep. One line each; email is lowercased and format-checked |
| `status` | Workflow state (below) |
| `last_contacted_at` | Set when you mark a prospect contacted and no date exists yet |
| `follow_up_at` | Optional date; counted as "Follow-ups due" when it is in the past and the prospect is not closed or declined |
| `disclosure_status` | `not_discussed`, `disclosed_no_consideration`, `disclosed_review_unit`, `declined_unit`, `not_applicable` |
| `notes` | Private, up to 4,000 characters |
| `created_at`, `updated_at` | ISO timestamps |

## Status workflow

```
researching → queued → contacted → replied → unit_requested → unit_received → closed
```

- Any active state can move to `declined` or `closed`.
- `declined` and `closed` can be reopened to `researching` deliberately.
- No other shortcut is accepted. Moving straight from `researching` to
  `unit_received` is refused by the library, the studio and the tests.
- Marking a prospect `contacted` records today as `last_contacted_at` when no
  contact date is stored. This is bookkeeping only; it does not send anything.

## Segments and templates

Templates live in `data/outreach-templates.ts`. Four are provided:

| Template id | Segment | Purpose |
| --- | --- | --- |
| `budget-hardware-review-unit` | Budget hardware | First contact: product record, SpudScore, Potato Labs, review-unit terms |
| `mini-pc-review-unit` | Mini PC companies | Same, with emphasis on the exact configuration and firmware |
| `accessories-review-unit` | Computer accessories | Same, with emphasis on compatibility, box contents and requirements |
| `emerging-tech-intro` | Emerging technology brands | Coverage enquiry for new brands; explains both evidence channels and what not to promise |

Every template:

- describes The Rotten Potato as an **emerging independent technology
  publication**, with the official slogan;
- explains **SpudScore** (third-party review aggregation with a published
  method, sources, confidence and unrated states) separately from **Potato
  Labs** (our own testing, with hardware, commands, raw logs and limits; the
  lab is new and says so);
- states that loaned or gifted hardware is disclosed, is never a guarantee of
  coverage, a score or a favourable conclusion, is returned on request, and
  that scores are not for sale and manufacturers do not see coverage first;
- gives the corrections route ("send us the source and we correct the record in
  public");
- uses only four placeholders: `{{company}}`, `{{contact_name}}`,
  `{{sender_name}}`, `{{product_interest}}`.

The renderer replaces values on a single line (newlines are collapsed), shows
`[missing: key]` and lists what is missing rather than letting an unfinished
message look ready, and reports unknown placeholders. A claim linter rejects
audience figures, superlatives, coverage guarantees, claimed partnerships and
paid-review offers. `validateOutreachTemplate()` runs the placeholder, length
and claim checks; the tests run it against every shipped template.

## Using the studio

1. Open **Outreach** in the admin navigation (`/admin/outreach`).
2. Add a prospect: company, segment, optional website and contact details,
   disclosure state and follow-up date. It starts at `Researching`.
3. Open the prospect and pick a template. The preview is filled with the
   company, contact name, your display name and (if passed in the query) the
   product interest. Copy the text into your own mail program and send it
   yourself. Do not add readership numbers or promises.
4. Record what happened with the status buttons and disclosure selector.
   Nothing is sent by the studio.
5. When a company sends hardware, note it in the research record and use
   `disclosed_review_unit` as the disclosure state. Keep the loan return date
   in the notes.
6. Delete a record (owner only) when the contact details no longer need to be
   kept.

## Rules for editors and the owner

- Do not contact a company on the publication's behalf unless the owner asked
  you to.
- Do not promise coverage, a score, a publication date or a favourable
  conclusion. The templates already say a unit guarantees none of these.
- Do not collect more personal data than needed to write one message. Prefer
  a company media address over an individual's details.
- Do not send unsolicited bulk mail. One relevant, specific message beats a
  mail merge.
- Never put readership figures, audience demographics, partnerships, awards or
  endorsements in an outreach message or the media kit. They do not exist as
  verified facts yet.
- If a company sends a correction, point them to `/corrections` and record it
  in the corrections log; never silently edit a published claim.

## Verification (15 December 2026)

- `bun test src/lib/outreach.test.ts`: 19 pass, 0 fail, 218 assertions — covers
  validation, unsafe URLs and control characters, status transitions, search,
  counts, delete, templates, claim lint and the studio routes (anonymous 303,
  member 403, CSRF 403, foreign-origin 403, owner-only delete, 404).
- HTTP drill against a copy of the working database on a spare port with a
  temporary owner account: 21/21 checks passed — anonymous `GET
  /admin/outreach` → `303 /login?next=…`; owner page `200` with the honest
  empty state and nav link; create with CSRF → `303` and stored row; detail and
  template preview render values and `[missing: …]` warnings; status moves
  `researching → queued → contacted` → `303` with audit rows; skipped move
  refused; CSRF-less status POST → `403`; one prospect and three audit rows in
  the temporary database. Evidence: `.data/qa-outreach/evidence.json`. The
  temporary server was stopped and the temporary database (including the
  temporary owner account and the QA prospect) was deleted.
- The table was created on an existing database copy by `ensureSchema()`
  without touching existing rows.

## Known gaps

- There is no bulk import or export of prospects; records live in the local
  D1/SQLite database and should be handled like other private operational data
  (backups, not public seeds).
- No reminder notifications are sent; "Follow-ups due" is shown only when
  someone opens the studio.
- The studio has no email integration by design. Sending happens in the
  owner's own mail program.
- `.github`/CI and the docs index are maintained by the parent release
  workstream.
