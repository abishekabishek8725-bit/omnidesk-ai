# OmniDesk AI

**One Workspace. Multiple Minds. Unlimited Possibilities.**

OmniDesk AI is a full-stack multi-model AI SaaS platform featuring live streaming chat, parallel 3-model comparison, a 4 + 1 specialist **AI Council**, structured projects, grounded PDF/text document intelligence, real-time WebSocket multiplayer rooms, and usage tracking—backed by PostgreSQL and Firebase Authentication.

## Architecture

- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4 (dual dark/light theme), Lucide Icons, `react-markdown` + `remark-gfm`, Recharts.
- **Backend**: Express + WebSockets (`ws`) running in `server.ts` on port `3000`.
- **Database**: PostgreSQL (Cloud SQL) managed via Drizzle ORM (`src/db/schema.ts`, `src/db/repository.ts`).
- **Authentication**: Firebase Authentication (Google Sign-In) with server-side ID token verification via `firebase-admin`.
- **AI Gateway**: Server-side `@google/genai` Interactions API (`gemini-helium`, `gemini-4-hydrogen`, `gemini-3.5-flash-lite`) with optional **OpenRouter** support (`OPENROUTER_API_KEY` env var).

## Database Tables

1. `users` — User profiles, theme preference, default model.
2. `projects` — Reusable project workspaces and system instructions.
3. `conversations` — Saved chat, comparison, and AI Council sessions.
4. `messages` — Ordered turns, agent role labels, token/latency metadata.
5. `documents` — Uploaded PDF/text files, extracted text, and summaries.
6. `rooms` — Shared collaborative rooms with unique invite codes.
7. `room_members` — Role-based membership (`owner`, `editor`, `viewer`).
8. `room_messages` — Real-time room messages (team + shared AI replies).
9. `usage_records` — Token counts, estimated cost, and latency logs.

## API Overview

| Endpoint | Description |
| --- | --- |
| `GET /api/config` | Public model catalog and provider availability flags |
| `GET/PATCH /api/me` | Authenticated profile, theme, and model preferences |
| `GET/POST/PATCH/DELETE /api/projects` | Project CRUD with custom instructions |
| `GET/DELETE /api/conversations` | Conversation history management |
| `POST /api/chat/stream` | SSE streaming AI chat with PostgreSQL persistence |
| `POST /api/compare` | Parallel 2–3 model comparison + objective evaluation |
| `POST /api/council` | 4 parallel specialist agents + Synthesis Chair JSON |
| `GET/POST/DELETE /api/documents` | PDF (Gemini extraction) and text file indexing |
| `POST /api/documents/:id/ask` | Grounded Q&A restricted to uploaded document text |
| `GET/POST /api/rooms`, `POST /api/rooms/join` | Shared rooms creation and invite-code join |
| `PATCH /api/rooms/:id/members/:userId` | Owner-only permission updates |
| `POST /api/rooms/:id/messages` | Post message (optionally invoking shared room AI) |
| `GET /api/usage` | Aggregated usage metrics by feature and model |
| `WS /ws` | Live WebSocket sync for room messages and presence |

## Local Development (macOS / Linux)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure `.env` based on `.env.example` (never commit secrets).
3. Push Drizzle schema to PostgreSQL:
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
4. Start the full-stack server on port `3000`:
   ```bash
   npm run dev
   ```

## Security Safeguards

- All AI provider keys remain strictly in server-side `process.env`.
- Every protected API route and WebSocket join verifies Firebase ID tokens.
- Input payloads are validated with `zod`; DB access uses parameterized Drizzle queries.
- Uploaded files are size-bounded (6 MB) and extension/MIME validated.
- AI and API routes are protected with `express-rate-limit`.
- Markdown rendering avoids raw HTML injection and restricts links to `http`/`https`.

## Production Build

```bash
npm run build
npm run start
```
