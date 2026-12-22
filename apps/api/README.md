```txt
npm install
npm run dev
```

```txt
npm run deploy
```

## Credit billing and usage

Apply migrations through `0030_subscription_allowance_adjustments.sql` with the existing D1 migration workflow
before using the updated AI endpoints. The initial mode is `shadow`: upstream
usage is recorded, but user wallets are not charged. Real provider requests still
incur costs in this mode.

The web `/credits` page displays balances, ledger entries, model usage, saved image
results and explicit price-version/spending-cap consent for other services such as
companion drafting and connection tests. The admin `/billing`
page manages confirmed manual credit grants, immutable prices, budgets, credit
reversals and unresolved operations. These pages use `/rpc/billing`; there is no
online payment callback. Manual subscription authorizations can include scheduled
promotional credits after migration 0023 (see below).

New chat/image price versions default to fixed charges: 1 ledger unit (0.001
point) per delivered user message, including group chat, and 20 points per
delivered image. Admins can change either amount or select usage pricing.
Fixed prices do not add token charges or processing fees; procurement usage and
costs are still recorded separately. Existing price versions retain their rules.
This addition uses the existing price JSON and needs no migration beyond 0022.

Web chat and image composers use `GET /rpc/billing/quote` before sending and
display available/reserved credits. Single/group chat and images charge the current
server-selected price without a consent dialog or account-wide spending cap.
Requests reserve credit first; a delivered reply settles one chat turn, including
multiple group replies, and an undelivered request releases its reservation.
Migrations 0026 and 0027 update the database guard accordingly; they retain account,
balance and procurement budget checks.
It never adds accepted price versions or raises the user's cap for other services.
`GET /rpc/billing/operations/:id` returns only the caller's operation for the
actual debit receipt. Wallet refreshes follow request lifecycle and account-scoped
cross-tab notifications; frontend balances are never decremented optimistically.

Fixed pricing also supports `procurementStatus: estimated` with a temporary zero
procurement estimate. This is recorded in the price snapshot, not represented as
a reconciled supplier bill. A zero estimate can run with zero cost budgets while
retail prices, wallet checks and other services' spending consent remain enforced. Positive procurement
estimates still require sufficient budgets. No additional schema migration is needed.

See [credit billing rollout](../../docs/credit-billing-rollout.md) for activation,
known boundaries and manual acceptance steps. No migration or verification
commands were executed as part of this implementation.

## Subscription management

Admin `/subscription-plans` manages the searchable plan catalog, capability
configuration, editing, enabling/disabling and soft deletion. `/subscriptions`
shows each user's latest authorization, including expired or revoked records. Both entry points share the user assignment flow:
look up an exact user ID or email, review the resolved account and current plan,
then confirm the replacement. Web `/profile` displays the full user ID with a
copy button for this workflow. Its “套餐额度” section displays the actual current-period
allowance, original rights, expiry, next grant, companion usage and separate paid/subscription/other
promotional balances. Chat and images bill directly without separate confirmation;
other services retain their price consent and spending caps.

- `GET /rpc/subscription/user/lookup?userId=...` or `?email=...`: resolve one account;
  email matching is case-insensitive. These fields are mutually exclusive.
- `POST /rpc/subscription/user/assign`: assign an active plan to an active web
  user. Submit the resolved `userId`, `expectedBindingId` and `expectedBindingStatus`
  (both `null` for no previous authorization), a reason and an idempotency key.
  The UI also supplies `expectedPlanUpdatedAtMs`, so changing a
  plan or assignment after review requires another review.
- `POST /rpc/subscription/user/renew`: immediately start a new authorization for
  the current plan using its latest active configuration. It does not extend the
  remaining days; old unused subscription credits expire.
- `POST /rpc/subscription/user/revoke`: end the current authorization with a reason.
- `POST /rpc/subscription/plan/enable`: re-enable a disabled, non-deleted plan.
- `GET /rpc/subscription/report`: admin-only cumulative plan grants, consumption,
  recognized revenue and known/unknown/estimated procurement costs.

Apply the existing D1 migrations through `migrations/0030_subscription_allowance_adjustments.sql`
before deploying these changes (`pnpm --filter @repo/api db:migrate:local` for local D1).
These migrations have not been run automatically. Plan assignment includes spendable
credits; administrators do not perform a separate grant action.

0024 enables automatic activation of still-valid legacy bindings whose
`credit_start_at_ms` is null. 0025 also covers zero-credit snapshots that already
have a credit anchor but have never received subscription credits. Both link to
the catalog plan's included credits once, only for active users and
when no subscription grant exists. All other snapshot fields, the original
assignment time and expiry remain unchanged. An existing credit anchor is retained;
otherwise the original assignment anchors the period. Only the current period is
credited, with no historical catch-up. The transition and balance entry are atomic
and retain an immutable system audit. Zero-credit plans remain pending so setting
a positive allowance later automatically links eligible bindings. Migration 0030
also preserves the original cadence during this activation.

Increasing catalog credits now adds only the difference to each active user's current
period. The plan update endpoint awaits synchronization; balance reads and scheduled
sync also repair earlier unapplied increases. Existing spent/reserved units, dates,
cadence and other rights stay unchanged. Lowering the catalog does not claw back
current-period credits; future periods use the latest amount, including zero.
The current grant's total units and its positive ledger difference change in one
transaction, with an immutable `subscription_allowance_adjustments` audit. Retries
and lowering then raising below an already applied amount cannot duplicate credits.
An administrator is attributed only when synchronization still sees that save's
catalog version; delayed reconciliation is attributed to the system. Original
authorization snapshots remain unchanged; displayed current/history amounts come
from the actual current/last grant, never the remaining wallet balance.

Assignment includes the first credit grant atomically. Further grants follow a
fixed number of days, not calendar months. The worker's existing scheduled handler
and balance/quote/request paths reconcile the current period idempotently. Expired
periods are not backfilled, and unused credits do not roll over. Replacing or
revoking a plan expires its available promotional credits, while existing reserves
settle under the original request. Paid balances and existing companions, messages
and images are retained. Reassigning the same plan is a no-op. Renewal is an explicit
new period, never a prerequisite for accessing already included plan credits.

Companion limits (including drafts and archived companions), group chat, cross-agent
replies, discovery and exact platform provider/model allowlists are enforced on the
server. Basic accounts allow one companion and single chat; their existing data
remains accessible. BYOK does not charge platform credits but still obeys feature
rights. Time evolution is not implemented and is not offered as an available
capability. Payments and cash refunds remain outside this workflow; subscription
credits have zero cash revenue. Catalog prices are never counted as receipts.

[For generating/synchronizing types based on your Worker configuration run](https://developers.cloudflare.com/workers/wrangler/commands/#types):

```txt
npm run cf-typegen
```

Pass the `CloudflareBindings` as generics when instantiation `Hono`:

```ts
// src/index.ts
const app = new Hono<{ Bindings: CloudflareBindings }>()
```

## HeraHaven image generation

The web `/gpt-image` page calls the authenticated `/rpc/image-generation/herahaven` API.
The service extracts the chat -> buy-message -> authenticated CDN download workflow
from `grok/api_client.py`. It preserves the original image format.

Connection parameters are fixed in `src/image-generation/herahaven-config.ts`, using
the Python client's token, character ID, session ID, elapsed time (497 seconds), and
empty premade ID. The browser sends only a prompt and cannot override these parameters.
The token stays in the API service and is never returned to the browser.

This provider does not support reference images, output-size parameters, or GPT Image
model selection. Its buy-message operation can consume the provider account's credits.

## Companion discovery

The web `/discover` and `/discover/detail?agentId=...` pages use the authenticated
`/rpc/agent/discover` API. Only public, published companions from active creators
are discoverable. Public responses expose character descriptions and images, not
internal prompts, private conversations, or memories.

- `GET /` lists companions, with `q`, `sort=newest|popular`, `favorites=true|false`,
  and an opaque `cursor` for pagination. Popularity is the real favorite count.
- `GET /:id` reads public details; `GET /:id/image` reads the published portrait.
- `PATCH /:id/favorite` accepts `{ "favorite": true }` or `false`.
- `POST /:id/start` creates a private companion and portrait copy for the viewer,
  or reuses their existing copy. It restores archived conversations without
  replacing the viewer's edits, messages, or memories.

Apply `migrations/0021_discover_companions.sql` through the existing D1 migration
workflow before using these endpoints in each environment. The user/source unique
index makes repeated or concurrent starts reuse the same companion.

## My companion library

The authenticated `/rpc/agent/library` API powers the web `/companions` page.
`GET /` returns the viewer's own companions, including drafts, with actual message
previews and conversation preferences. `PATCH /:id` accepts only `pinned`,
`archived`, and `visibility`; it preserves character definitions and private data.
Archiving hides the companion from the active library and homepage, but does not
unpublish its public character profile. Visibility controls discovery separately.

`POST /:id/start` enables a complete draft or restores an existing companion and
returns its ID for opening the homepage conversation. Incomplete drafts require
editing first. These endpoints reuse the existing companion and conversation
preference tables; there is no additional migration.

## Companion memories

The web `/memories` page uses `/rpc/agent/my/:agentId/memories`. All operations
require a web access token and are scoped to the current user's own companion,
including drafts and archived companions. No additional migration is required.

- `GET /` accepts `page` (default 1), `pageSize` (default 24, maximum 100), `q`,
  `type`, `status=all|active|disabled`, and `sort=recent|important|oldest`.
  `total` counts matching records; `counts` and `types` describe all non-deleted
  memories for this companion, regardless of the current filters. `items` is
  one page, so its length must not be displayed as the complete memory count.
- `POST /` accepts `{ type, content, importance? }`. New memories are active,
  use importance 3 by default, and have no source message. The response is the
  created memory. Types are 1–80 characters; content is 1–2000 characters;
  importance is an integer from 1 to 5.
- `PATCH /:memoryId` edits content, type, importance or active/disabled status.
  Deleted records cannot be reactivated through this endpoint.
- `DELETE /:memoryId` is an idempotent soft deletion. The record disappears
  from the memory library and future active-memory retrieval. It does not
  delete source messages or conversation summaries, or prevent later chats
  from extracting similar memories again.

Source-message joins verify both the user and companion. Enabled memories are
eligible for the companion's single and group chats, subject to the existing
importance ordering and context limits; enabling does not force every memory
into every reply.
