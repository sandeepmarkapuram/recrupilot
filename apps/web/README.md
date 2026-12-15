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

Fresh project: run `supabase/schema.sql` (repo root) in the Supabase SQL editor.
Existing project: run the files in `supabase/migrations/` in order. `*_realtime_publication.sql` adds the tables
to the `supabase_realtime` publication; without it the live updates (and the sidebar "Live sync" dot) stay off.
RLS policies are dev-only and open to the anon key; tighten them before production.

## Views

| Route | Purpose |
| --- | --- |
| `/candidates` | Talent pool: stats, search, portal filter, cards/table; candidate drawer with AI summary, submission history, assign to client & job order |
| `/pipeline` | Drag-and-drop Kanban over `client_submissions` (optimistic, rolls back on error), client filter pills (`?client=`), recruiter notes |
| `/team` | Team Lead / Recruiter tabs for `recruiter_tasks` and `eod_reviews` |

The AI command bar is persistent: live mic equalizer while recording, engine status pill, and a history popover over `command_logs`.
All tables sync through Supabase Realtime, so rows written by the worker (sourcer, voice commands) appear without a reload. It posts to `VITE_WORKER_URL` at `/api/command/text` (JSON `{ text, command }`)
and `/api/command/voice` (`FormData` field `audio`).

## Scripts

`dev`, `build` (type-check + production build), `typecheck`, `preview`.
