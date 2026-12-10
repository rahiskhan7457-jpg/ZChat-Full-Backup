# Project memory

## Product intent & audience

- App is called **ZChat** — appears to be a chat/communication app with sign-in, calling, and chat features (screens, avatar, chat data hooks, message handling).

## Brand personality & voice

- Not yet inferred.

## Visual design & UX direction

- Screens, shared components (avatar, buttons), and context-driven state suggest a standard app layout; no specific aesthetic details confirmed yet.

## Decisions, constraints & rationale

- Framework: **Vite + React**; standard Vite entry point at `src/main.tsx` is required for the build.
- Project uses the `@/` path alias mapped to `src/`; imports throughout rely on it, so keeping files under `src/` is essential.
- Restructured flat root-level source files into: `src/screens/`, `src/components/`, `src/context/`, `src/lib/`, `src/types/`.
- Deleted unused duplicates: `avatar.ts`, `useChatData.ts`, `useMessages.ts` (single source of truth preferred).
- Environment type declarations must live in `src/` for the type-check to pass.
- Build and type-check both pass as of last turn.

## Open questions & assumptions

- Exact product scope (voice/video calls vs. text chat) not yet confirmed.
- No brand, styling system, or UI library details captured yet.