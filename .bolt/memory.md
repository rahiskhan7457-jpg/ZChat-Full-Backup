# Project memory

## Product intent & audience

- **ZChat** — a chat/communication app: sign-in, friending, text chat, and calling (voice/video).
- Core features confirmed by applied schema: read receipts, reactions, message edit, star, pin, delete-chat-for-me, phone lookup, direct messaging, presence, account deletion/recovery, and media sharing (photo/video/files) via a private storage bucket with 100 MB upload limit.
- Calling scope implemented: 1-on-1 voice/video with accept, decline, mute, camera on/off, speaker, hold, end; incoming calls ring even when the app is opened after a call started. Group calling identified as the next upgrade, pending user confirmation that 1-on-1 is stable.

## Brand personality & voice

- Not yet inferred.

## Visual design & UX direction

- **OPPO ColorOS 7-style glossy "water-bubble" buttons** applied across call controls, chat attachments, and search — with sheen and press animations.
- PWA presentation: installable with home-screen icon and offline app shell; works in browser and intended as base for future Expo Android/iOS and desktop builds.

## Decisions, constraints & rationale

- Framework: **Vite + React**; standard Vite entry point at `src/main.tsx` required for the build.
- `@/` path alias maps to `src/`; all files must live under `src/`.
- Source layout: `src/screens/`, `src/components/`, `src/context/`, `src/lib/`, `src/types/`; duplicates removed in favor of single sources of truth.
- Supabase backend; `.env` at project root with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (client reads the anon key, no rename needed).
- Live schema: five tables — `profiles`, `friendships`, `messages`, `calls`, `call_signals` — all with RLS enabled, plus the private media bucket and helper functions. All 13 migrations applied (originals + anon-execute revoke, recipient media policy fix, calls/call_signals realtime publication).
- Security fix: functions callable by unauthenticated users locked down to authenticated-only; remaining advisor warnings are expected (app-called functions verify the caller internally).
- Call architecture: call context owns WebRTC streams and exposes `remoteStream`; the call overlay attaches it to a full-screen video (video calls) or hidden audio element (voice calls) with automatic playback.
- Media storage rule was fixed so recipients can view/download shared files (previously blocked by storage policy).
- Friend-finding by phone number plus device contact picker (Android/Chrome); "Request", "Upload File", and "Upload Contacts" buttons removed — "Connect" and "Import" kept as small buttons.
- ZChat is an installable PWA (manifest, service worker / offline shell) so future native wrappers can reuse the same codebase.
- Build and type-check pass as of last turn. Contacts-file parser removed from `src/lib/contacts.ts` (Upload File option dropped); picker + phone lookup remain.

## Open questions & assumptions

- Calls and media transfer need real two-account testing: place a call (accept, decline, mute, camera, speaker, hold, end) and send/download a photo between accounts.
- Web limitations to revisit in native wrappers: true loudspeaker switching (web uses per-device selection) and ringing while the app is closed (web rings only while ZChat is open).
- Group calling is the next planned upgrade after 1-on-1 is confirmed stable.