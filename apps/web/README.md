# RecruPilot Web

React + Vite + TypeScript + Tailwind CSS v4 front end for RecruPilot.

## Run

```
npm --prefix apps/web install
cp apps/web/.env.example apps/web/.env   # then fill in the Supabase values
npm --prefix apps/web run dev            # http://localhost:5173
```

Without `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` the app runs on in-memory demo data.

## Database

Run `supabase/schema.sql` (repo root) in the Supabase SQL editor. Its RLS policies are
dev-only and open to the anon key; tighten them before production.

## Views

| Route | Purpose |
| --- | --- |
| `/candidates` | Talent pool, search and portal filter, assign to client |
| `/pipeline` | Drag-and-drop Kanban over `client_submissions`, recruiter notes |
| `/team` | Team Lead / Recruiter tabs for `recruiter_tasks` and `eod_reviews` |

The AI command bar is persistent. It posts to `VITE_WORKER_URL` at `/api/command/text` (JSON `{ text, command }`)
and `/api/command/voice` (`FormData` field `audio`).

## Scripts

`dev`, `build` (type-check + production build), `typecheck`, `preview`.
