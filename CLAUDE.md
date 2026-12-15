# RecruPilot

Crelate-style Recruitment CRM + ATS with an AI voice/text command bar and TL/EOD task management.
Full standards live in `.clinerules`; this file holds the rules Claude must follow on every task.

## Layout

| Path | What |
| --- | --- |
| `apps/web` | React + Vite + TypeScript + Tailwind v4 UI (port 5173) |
| `apps/worker` | Express + TypeScript (`strict`) worker (port 8001): `/api/command/text`, `/api/command/voice`, `/api/source` |
| `apps/worker/src/sourcer.ts` | Playwright multi-site sourcer (GitHub + LinkedIn/Stack Overflow X-ray) with Groq normalisation, upserts `candidates` on `profile_url` |
| `supabase/schema.sql`, `supabase/migrations/` | Database schema; add a migration for every schema change and keep `schema.sql` in sync |

## Commands

- `npm run dev` (repo root): starts worker and web together via `concurrently`.
- `npm run typecheck` (repo root), or `npx tsc --noEmit` inside `apps/worker` and `apps/web`.
- `npm --prefix apps/web run build`: production build.
- Use `npm --prefix <dir> ...` rather than `cd <dir> && ...`.

## Environment

- `apps/web/.env`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_WORKER_URL`.
- `apps/worker/.env`: `PORT`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`.
- Values starting with `YOUR_` are treated as unset: the web app falls back to demo data, the worker to its local parser.
- Never commit a `.env` file. Only `.env.example` files are tracked.

## Mandatory: finish every feature or fix with commit and push

After completing any feature or fix, always:

1. Run the typechecks (`npm run typecheck` from the root) and confirm zero errors.
2. Run `git status` and verify no `.env` file (other than `.env.example`) is listed or staged.
   If one is, stop and fix `.gitignore` before going further.
3. Stage all changes: `git add -A`.
4. Re-check `git diff --cached --name-only` for `.env` files or other secrets.
5. Commit with a clear conventional commit message (`feat:`, `fix:`, `chore:`, `refactor:`, `docs:`, `test:`).
6. Push: `git push origin main`.
