# OmniDesk AI — Cross-Platform Packaging, Deployment & Launch Guide

## Current Verified Architecture (Running in this Workspace)

- **Shared Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4 (dark/light dual theme), Lucide Icons, `react-markdown` + `remark-gfm`, Recharts.
- **Backend Server**: Express + WebSockets (`ws`) in `server.ts` on port `3000`.
- **Database**: Hosted PostgreSQL (Cloud SQL) managed via Drizzle ORM (`src/db/schema.ts`) — 10 verified tables (`users`, `projects`, `project_prompts`, `conversations`, `messages`, `documents`, `rooms`, `room_members`, `room_messages`, `usage_records`).
- **Authentication**: Firebase Google Sign-In with cryptographic server-side ID token verification (`firebase-admin`).
- **AI Gateway**: Server-side `@google/genai` Interactions API (`gemini-helium`, `gemini-4-hydrogen`, `gemini-3.5-flash-lite`) + optional OpenRouter gateway (`OPENROUTER_API_KEY`).
- **Cross-Platform Shell**: Tauri 2 configuration prepared in `src-tauri/` (`tauri.conf.json`, `Cargo.toml`, `capabilities/default.json`) + `public/manifest.webmanifest` + `public/app-icon.svg`.

> **Note on Python/FastAPI**: This runtime executes Node.js (`tsx server.ts`) connected to Cloud SQL PostgreSQL. If you later deploy an independent Python/FastAPI + SQLAlchemy + Alembic service outside this environment, set `VITE_API_BASE_URL` in your frontend build so the shared React + Tauri 2 UI targets it seamlessly (`src/lib/platform.ts`).

---

## macOS Installation & Local Setup

```bash
# Prerequisites: Node.js 20+, Rust (rustup), Xcode Command Line Tools
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
xcode-select --install

git clone <your-repo-url>
cd omnidesk-ai
npm install
cp .env.example .env
# Fill GEMINI_API_KEY and SQL_* (or optional OPENROUTER_API_KEY)
npm run dev
```

---

## Desktop Builds (Tauri 2 — macOS & Windows)

```bash
npm install -D @tauri-apps/cli
# Development desktop window
npx tauri dev

# Production macOS .app / .dmg (run on macOS)
npx tauri build --target universal-apple-darwin

# Production Windows .msi / NSIS installer (run on Windows)
npx tauri build
```

Generate native platform icon sets before release:
```bash
npx tauri icon public/app-icon.svg
```

---

## Mobile Builds (Tauri 2 — Android & iOS)

```bash
# Android (requires Android Studio, SDK, NDK)
rustup target add aarch64-linux-android armv7-linux-androideabi
npx tauri android init
npx tauri android dev
npx tauri android build --apk --aab

# iOS (requires macOS + Xcode 15+ + Apple Developer signing)
rustup target add aarch64-apple-ios aarch64-apple-ios-sim
npx tauri ios init
npx tauri ios dev
npx tauri ios build
```

Ensure `VITE_API_BASE_URL=https://api.yourdomain.com` is set at build time so native desktop/mobile apps communicate exclusively over HTTPS to your deployed backend.

---

## Web Deployment

1. Provision managed PostgreSQL and apply schema:
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
2. Set runtime secrets: `GEMINI_API_KEY`, `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, and optional `OPENROUTER_API_KEY`.
3. Build and run:
   ```bash
   npm run build
   npm run start
   ```

---

## Security Checklist

- [x] Provider API keys kept strictly server-side (`process.env`).
- [x] Firebase ID tokens verified cryptographically on every protected REST route and WebSocket join.
- [x] Parameterized Drizzle ORM queries with user-ownership checks on every read/write/delete.
- [x] Zod input validation and `express-rate-limit` throttling (25 AI req/min, 120 API req/min).
- [x] Upload format allowlist and 6 MB ceiling on Document Intelligence.
- [x] Safe Markdown rendering (`react-markdown`) without raw HTML injection.
- [x] Privacy Policy, Terms of Service, Data Retention Policy, AI Provider Disclosure, and cascading Account Deletion (`DELETE /api/me`).
- [ ] Configure production HTTPS domain, custom CORS origin allowlist, and code-signing certificates before public store release.

---

## Public Launch Checklist

- [ ] Run `npx tauri icon public/app-icon.svg` to produce App Store / Play Store / DMG / MSI icon bundles.
- [ ] Set up Apple Developer signing (macOS notarization & iOS App Store Connect) and Android release keystore.
- [ ] Configure custom OAuth authorized domains in Firebase Console for production URLs.
- [ ] Add automated integration tests (Playwright E2E + API contract checks) in GitHub Actions.
- [ ] Monitor PostgreSQL backups, error logs (excluding prompt content), and AI cost alerts.
