# Agent Gateway

Programmatic access to FuckLog for scripts and AI agents (Claude, Muse or any MCP or HTTP client). Everything a contributor does on their own cases through the web UI can be done through the **REST API** (`/api/v1`) or the **MCP server** (`/api/mcp`). Test data only.

- Agents act as the **owner of the API key**, within the key's permissions, and never with moderation rights (even when the owner is an administrator).
- Cases are created as **drafts**. Nothing is published without a moderator.
- Both interfaces call the same case service as the web UI (`lib/server/cases.ts`): same validation, permissions and status transitions.

## Architecture

```
web UI (server actions) ─┐
REST /api/v1 ────────────┼─> agent operations ─> case service ─> SQLite
MCP  /api/mcp ───────────┘   (lib/server/agent-operations.ts)  (lib/server/cases.ts)
```

| Module | Role |
|---|---|
| `lib/agent-api.ts` | Operation catalogue, JSON Schemas (the validation source, also published), error codes, API ↔ service mapping. Pure. |
| `lib/openapi.ts` | OpenAPI 3.1 document generated from the catalogue. |
| `lib/server/agent-gateway.ts` | Settings and switches, API keys, authentication, rate limit, idempotency, request log, body size limit. |
| `lib/server/agent-operations.ts` | Permission, validation, idempotency, execution and error mapping of one operation. |
| `lib/server/rest-api.ts`, `lib/server/mcp-server.ts` | Transports. |
| `app/admin/debug/` | Administration page. |

## Quick start

```sh
pnpm dev        # http://127.0.0.1:3000, /admin/debug enabled in development
```

1. Sign in as `admin@fucklog.local` / `FuckLog-local-2026!`, open **Administration → Agents et API** (`/admin/debug`).
2. Tick **Agent Gateway** and save (the gateway starts disabled).
3. Generate a key: name it, choose the account it acts for (for example `test@fucklog.local`), keep the permissions you need. Copy the key: it is shown once.
4. `export FUCKLOG_API_KEY=fl_...` and run the examples below. Cases appear immediately in that account's **Mes dossiers**.

## Configuration

Environment variables (server side, read at each request):

| Variable | Default | Effect |
|---|---|---|
| `FUCKLOG_ADMIN_DEBUG_ENABLED` | on in `next dev`, off otherwise | `true` enables `/admin/debug` and its actions, `false` disables them. |
| `FUCKLOG_AGENT_GATEWAY_ENABLED` | — | `false` forces the whole gateway off, whatever the administration says. |
| `FUCKLOG_REST_API_ENABLED` | — | `false` forces the REST API off. |
| `FUCKLOG_MCP_SERVER_ENABLED` | — | `false` forces the MCP server off. |
| `FUCKLOG_API_RATE_LIMIT` | `60` | Requests per minute and per key. |
| `FUCKLOG_API_MAX_REQUEST_BYTES` | `8388608` (8 MiB) | Maximum request body (base64 evidence needs ~4/3 of the file size). |
| `FUCKLOG_API_MAX_FILE_BYTES` | `5242880` (5 MiB) | Maximum evidence file, capped at 5 MiB (same as the web UI). |
| `FUCKLOG_API_KEY_TTL_DAYS` | `90` | Default validity of new keys; `0` means no expiry. |
| `FUCKLOG_API_LOG_RETENTION_DAYS` | `30` | Request log retention. |

The gateway, REST and MCP switches and the five limits can also be changed in `/admin/debug` (stored in `agent_settings`); an administrator value overrides the environment default, except that an environment `false` switch always wins. A service is available only when the gateway **and** its own switch are on.

**Network exposure.** `pnpm dev` and `pnpm start` listen on `127.0.0.1` only. Exposing the instance (`--hostname 0.0.0.0`, a tunnel) is an explicit choice and is not supported for real data.

## API keys

- Created in `/admin/debug` by an administrator, always **bound to an active account**. Using a key needs no administrator rights.
- Format `fl_` + 43 characters. Only a SHA-256 hash and the 10-character prefix are stored; the full key is displayed once.
- **Revoke** in `/admin/debug` (Clés API → Révoquer): refused immediately on both channels (`API_KEY_REVOKED`). Expired keys are refused with `API_KEY_EXPIRED`; keys of a disabled account with `INVALID_API_KEY`.
- Send it as `Authorization: Bearer <key>`.

| Permission | Allows |
|---|---|
| `cases:read` | `search_cases`, `get_case`, `list_events` |
| `cases:write` | `create_case`, `update_case`, `add_event`, `remove_event` |
| `cases:submit` | `submit_case` |
| `evidence:read` | `list_evidence` (metadata only) |
| `evidence:write` | `add_evidence`, `remove_evidence` |
| `reference:read` | `list_organizations`, `list_categories` |

A key only ever reaches its owner's cases: other cases answer `NOT_FOUND`. Keys cannot moderate or publish.

## REST API

Base URL `http://127.0.0.1:3000/api/v1`. OpenAPI 3.1: `GET /api/v1/openapi.json`.

| Method and path | Operation | Permission |
|---|---|---|
| `GET /health` | service status, no key needed | — |
| `GET /organizations?query=` | `list_organizations` | `reference:read` |
| `GET /categories?query=` | `list_categories` | `reference:read` |
| `POST /cases` | `create_case` | `cases:write` |
| `GET /cases?query=&status=&limit=` | `search_cases` | `cases:read` |
| `GET /cases/{caseId}` | `get_case` (with timeline) | `cases:read` |
| `PATCH /cases/{caseId}` | `update_case` | `cases:write` |
| `POST /cases/{caseId}/submit` | `submit_case` | `cases:submit` |
| `GET /cases/{caseId}/evidence` | `list_evidence` | `evidence:read` |
| `POST /cases/{caseId}/evidence` | `add_evidence` (JSON base64 or multipart field `file`) | `evidence:write` |
| `DELETE /cases/{caseId}/evidence/{evidenceId}` | `remove_evidence` | `evidence:write` |
| `GET /cases/{caseId}/events` | `list_events` | `cases:read` |
| `POST /cases/{caseId}/events` | `add_event` | `cases:write` |
| `DELETE /cases/{caseId}/events/{eventId}` | `remove_event` | `cases:write` |

### Case fields

All optional at creation (an incomplete case is a draft; `missingFields` lists what submission needs). Unknown fields are refused.

```json
{
  "title": "string ≤ 200",
  "description": "string ≤ 20000, paragraphs separated by a blank line",
  "organization": "string ≤ 200, prefer a name from list_organizations",
  "category": "string ≤ 100, prefer a name from list_categories",
  "incidentDate": "YYYY-MM-DD | null",
  "location": { "city": "string ≤ 120", "latitude": "number | null", "longitude": "number | null" },
  "events": [{ "type": "fact | complaint | response | resolution", "date": "YYYY-MM-DD", "description": "string ≤ 5000" }]
}
```

`events` is accepted by `create_case` only; afterwards use `add_event`. Event types are stored as `fait`, `demarche`, `reponse`, `resolution` (pre-existing values, unchanged). The case resource returns `id`, `status` (`draft`, `submitted`, `published`, `rejected`), the fields above, `missingFields`, `moderationNote`, `createdAt`, `publishedAt`, `url` (personal space, needs a browser session) and `publicUrl` (published cases only).

### Responses

```json
{ "success": true, "data": { "case": { "id": 12, "status": "draft", "url": "http://127.0.0.1:3000/mes-dossiers/12", "missingFields": [] }, "events": [] } }
```

```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Invalid input", "details": [{ "field": "incidentDate", "message": "must be a date formatted YYYY-MM-DD" }] } }
```

| Code | HTTP | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 422 | Input does not match the schema or business rules; `details` names each field. |
| `INVALID_JSON` | 400 | Body is not JSON. |
| `INCOMPLETE_CASE` | 422 | Submission refused; `details` lists missing fields. |
| `INVALID_TRANSITION` | 409 | Not allowed in the current status (for example editing a submitted case). |
| `NOT_FOUND` | 404 | Unknown resource, or a case of another account. |
| `UNSUPPORTED_FILE` | 415 | Unsupported type, or content not matching the declared type. |
| `FILE_TOO_LARGE`, `PAYLOAD_TOO_LARGE` | 413 | File or request above the limits. |
| `UNAUTHORIZED`, `INVALID_API_KEY`, `API_KEY_REVOKED`, `API_KEY_EXPIRED` | 401 | Key missing, unknown, revoked or expired. |
| `INSUFFICIENT_PERMISSION` | 403 | `details` names the required permission. |
| `FORBIDDEN_ORIGIN` | 403 | Browser request from another site. |
| `RATE_LIMITED` | 429 | With `Retry-After: 60`. |
| `IDEMPOTENCY_CONFLICT` | 409 | Idempotency key reused with a different request, or still in progress. |
| `SERVICE_DISABLED` | 503 | Gateway, REST or MCP switched off. |
| `METHOD_NOT_ALLOWED` | 405 | With an `Allow` header. |

### Idempotency

`create_case`, `add_event` and `add_evidence` accept an `Idempotency-Key` header (MCP: `idempotencyKey` argument), 1–200 visible ASCII characters, scoped to the API key. An identical request with the same key within 24 hours returns the stored response without creating anything; a different request with the same key returns `IDEMPOTENCY_CONFLICT`. Failed requests do not consume the key.

### curl examples

```sh
export FUCKLOG_API_KEY=fl_...
API=http://127.0.0.1:3000/api/v1

curl -s $API/health

curl -s -H "Authorization: Bearer $FUCKLOG_API_KEY" "$API/organizations?query=transport"

# One request: case and timeline
curl -s -X POST $API/cases \
  -H "Authorization: Bearer $FUCKLOG_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: demo-case-001" \
  -d '{
    "title": "Ascenseur hors service",
    "description": "Un ascenseur est hors service malgré un état officiel indiquant un fonctionnement normal.",
    "organization": "Réseau de transport fictif",
    "category": "Accessibilité PMR",
    "incidentDate": "2026-12-11",
    "location": { "city": "Clichy", "latitude": 48.904497, "longitude": 2.321806 },
    "events": [
      { "type": "fact", "date": "2026-12-11", "description": "Constat de la panne." },
      { "type": "fact", "date": "2026-12-11", "description": "Consultation des informations officielles contradictoires." }
    ]
  }'

# Incomplete draft
curl -s -X POST $API/cases -H "Authorization: Bearer $FUCKLOG_API_KEY" -H "Content-Type: application/json" -d '{"title":"Guichet fermé sans préavis"}'

# Timeline, evidence, update, submission (replace 1 with the case id)
curl -s -X POST $API/cases/1/events -H "Authorization: Bearer $FUCKLOG_API_KEY" -H "Content-Type: application/json" -d '{"type":"complaint","date":"2026-12-12","description":"Réclamation envoyée au service client."}'
curl -s -X POST $API/cases/1/evidence -H "Authorization: Bearer $FUCKLOG_API_KEY" -F "file=@constat.pdf;type=application/pdf"
curl -s -X PATCH $API/cases/1 -H "Authorization: Bearer $FUCKLOG_API_KEY" -H "Content-Type: application/json" -d '{"category":"Accessibilité PMR"}'
curl -s -X POST $API/cases/1/submit -H "Authorization: Bearer $FUCKLOG_API_KEY"
```

`/admin/debug` shows the same examples with the right host and a copy button.

## MCP server

- Endpoint `POST /api/mcp`, Streamable HTTP transport in **stateless** mode: each POST carries one JSON-RPC message and receives a JSON response. No SSE stream (`GET` answers 405), no session id. Protocol versions 2025-11-25, 2025-06-18 and 2025-03-26.
- Authentication: `Authorization: Bearer <key>` on every request, including `initialize`.
- `initialize` returns `instructions` describing the expected workflow (look up organizations and categories, create a draft with the stated facts only, never invent facts, dates, evidence or responses, return the case URL, submit only on request).
- Methods: `initialize`, `ping`, `tools/list`, `tools/call`. Tools have an English name, a title, a description, a JSON Schema input, an output schema and annotations (`readOnlyHint`, `destructiveHint`).
- Tool results carry the same envelope as REST in `structuredContent` (and as JSON text in `content`); failures set `isError: true` with the error code. Gateway refusals (missing or revoked key, disabled service, rate limit) are HTTP errors (401, 503, 429) carrying a JSON-RPC error whose `data` is the API error.

| Tool | Permission | Notes |
|---|---|---|
| `list_organizations`, `list_categories` | `reference:read` | optional `query` |
| `create_case` | `cases:write` | case fields + `events`, optional `idempotencyKey` |
| `search_cases`, `get_case` | `cases:read` | own cases only |
| `update_case` | `cases:write` | `caseId` + fields to change |
| `submit_case` | `cases:submit` | only when the user asks |
| `list_evidence` | `evidence:read` | metadata, never contents |
| `add_evidence` | `evidence:write` | `fileName`, `mimeType`, `contentBase64`, optional `idempotencyKey` |
| `remove_evidence` | `evidence:write` | |
| `list_events` | `cases:read` | |
| `add_event` | `cases:write` | `type`, `date`, `description`, optional `idempotencyKey` |
| `remove_event` | `cases:write` | |

### Claude Code

```sh
export FUCKLOG_API_KEY=fl_...
claude mcp add --transport http fucklog http://127.0.0.1:3000/api/mcp --header "Authorization: Bearer $FUCKLOG_API_KEY"
```

or in a project `.mcp.json` (Claude Code expands `${FUCKLOG_API_KEY}` from the environment; do not commit a key):

```json
{
  "mcpServers": {
    "fucklog": {
      "type": "http",
      "url": "http://127.0.0.1:3000/api/mcp",
      "headers": { "Authorization": "Bearer ${FUCKLOG_API_KEY}" }
    }
  }
}
```

Then ask, for example: "Crée un dossier FuckLog : ce matin l'ascenseur de la station était en panne…". The protocol is covered by automated tests (`lib/server/agent-gateway.test.ts`, `e2e/agent-gateway.spec.ts`); connecting an actual Claude Code session has not been tested yet.

### Muse and other agents

**Not tested with Muse.** Any agent can connect if it supports one of:

- an MCP client over **Streamable HTTP** with a custom `Authorization` header (use the URL and header above);
- HTTP tools from an **OpenAPI** document (`/api/v1/openapi.json`, bearer authentication).

Agents get no file system access to the server: evidence is sent explicitly as base64 (MCP, JSON) or multipart (REST), and checked by content.

### Reaching a local instance from a remote agent

The server listens on `127.0.0.1`. An agent running on the same machine (Claude Code, a local script) can reach it. A **cloud-hosted agent cannot**: `127.0.0.1` designates its own machine. Making the local instance reachable requires a tunnel or a public bind, which exposes the API and the database to the network. That is out of scope until the protections required for a public opening are validated (TLS, per-IP limits on failed authentications, encrypted evidence, audit log). Browser-based calls from other sites are refused (`FORBIDDEN_ORIGIN`).

## Security model

- Switches are enforced by the server on every request; the environment can force any service off.
- Keys: hashed, shown once, revocable, expiring, bound to an active account, granular permissions; the owner's rights are the upper bound (own cases only, no moderation).
- Business rules are those of the case service: drafts by default, editing only in draft, private or rejected status (a private case is a finalized declaration that was not submitted: a key with write permission can change it), submission only when complete, publication only by a moderator in the web UI.
- Evidence: checked by binary signature, size-limited, private by default (only the owner can make an item publishable, in the web UI); the API never returns file contents.
- Limits: per-key rate limit, request and file size limits, idempotency.
- Request log (`api_request_log`): key id, channel, operation name, HTTP status, error code, duration and time. Never bodies, keys, file contents or case data; unknown paths are logged as `unknown_endpoint`. Purged after the retention period.
- Origin check against the Host header: pages of other sites cannot call the API from a browser. It does not protect against DNS rebinding, where both headers hold the attacker's name; there, only the API key protects the data. A list of allowed hosts would close this gap and is not in place.

Known limits: no rate limit on failed authentications by IP, request log not tamper-proof, SQLite on one machine, no encryption at rest.

## Data model and rollback

Migration v2 (`PRAGMA user_version = 2`) only adds tables: `agent_settings`, `api_keys`, `api_request_log`, `idempotency_records`. Existing tables are unchanged, so the previous version of the application runs on a migrated database. To remove the gateway data: drop these four tables and set `PRAGMA user_version = 1`.
