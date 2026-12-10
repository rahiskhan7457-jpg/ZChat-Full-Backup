# Project memory

## Product intent & audience

- **ZChat** — a chat/communication app: sign-in, friending, text chat, and calling (voice/video).
- Core features confirmed by applied schema: read receipts, reactions, message edit, star, pin, delete-chat-for-me, phone lookup, direct messaging, presence, account deletion/recovery, and media sharing (photo/video/files) via a private storage bucket with 100 MB upload limit.

## Brand personality & voice

- Not yet inferred.

## Visual design & UX direction

- Screens, shared components (avatar, buttons), and context-driven state suggest a standard app layout; no specific aesthetic details confirmed yet.

## Decisions, constraints & rationale

- Framework: **Vite + React**; standard Vite entry point at `src/main.tsx` required for the build.
- `@/` path alias maps to `src/`; all files must live under `src/`.
- Source layout: `src/screens/`, `src/components/`, `src/context/`, `src/lib/`, `src/types/`; duplicates removed in favor of single sources of truth.
- Supabase is the backend. `.env` created in project root with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (anon key is a publishable-type key; client reads `VITE_SUPABASE_ANON_KEY`, so no rename needed).
- Database previously completely empty; all **eight migration files applied in order**. Live schema now has five tables — `profiles`, `friendships`, `messages`, `calls`, `call_signals` — all with RLS enabled, plus the private media bucket and helper functions.
- Security fix: functions that were callable by unauthenticated users were locked down to authenticated-only. Remaining advisor warnings are expected — app-called functions that verify the caller internally.
- Build and type-check pass as of last turn.

## Open questions & assumptions

- Voice/video call implementation details (WebRTC signaling via `calls`/`call_signals`) not yet verified end-to-end.
- No brand, styling system, or UI library details captured yet.