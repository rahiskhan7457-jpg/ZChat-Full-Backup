# Project memory

## Product intent & audience

- **ZChat** — a chat/communication app: sign-in, friending, text chat, and calling (voice/video).
- Core features confirmed by applied schema: read receipts, reactions, message edit, star, pin, delete-chat-for-me, phone lookup, direct messaging, presence, account deletion/recovery, and media sharing (photo/video/files) via a private storage bucket with 100 MB upload limit.
- Calling scope implemented: 1-on-1 voice/video with accept, decline, mute, camera on/off, speaker, hold, end; incoming calls ring even when the app is opened after a call started. Group calling identified as the next upgrade, pending user confirmation that 1-on-1 is stable.
- Friending flows: phone-number lookup, device contact picker (Android/Chrome), and QR codes — "My QR" modal plus a full-screen camera QR scanner (jsQR) that shows the scanned person's profile with a Chat button.

## Brand personality & voice

- Not yet inferred.

## Visual design & UX direction

- **OPPO ColorOS 7-style glossy "water-bubble" buttons** applied across call controls, chat attachments, search, and QR UI (scanner close/Scan Again buttons) — with sheen and press animations.
- QR scanner UX: opened full-screen from the Find Friends header ("Scan" button) and a "Scan QR" link in the contacts list; green scanline animation and bubble-style controls match the existing look.
- PWA presentation: installable with home-screen icon and offline app shell; works in browser and intended as base for future Expo Android/iOS and desktop builds.

## Decisions, constraints & rationale

- Framework: **Vite + React**; standard Vite entry point at `src/main.tsx` required for the build.
- `@/` path alias maps to `src/`; all files must live under `src/`.
- Source layout: `src/screens/`, `src/components/`, `src/context/`, `src/lib/`, `src/types/`; duplicates removed in favor of single sources of truth.
- Supabase backend; `.env` at project root with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- Live schema: five tables — `profiles`, `friendships`, `messages`, `calls`, `call_signals` — all with RLS enabled, plus the private media bucket and helper functions. All migrations applied, including: anon-execute revoke on functions, recipient media storage policy fix, calls/call_signals realtime publication, phone-lookup normalization (works with or without country code — important for 10-digit Indian numbers), and message-update realtime broadcast.
- Security: functions callable by unauthenticated users locked down to authenticated-only; remaining advisor warnings are expected (app-called functions verify the caller internally).
- Call architecture: call context owns WebRTC streams and exposes `remoteStream`; the call overlay attaches it to a full-screen video (video calls) or hidden audio element (voice calls) with automatic playback.
- Friend-finding UX: phone lookup + contact picker kept; "Request", "Upload File", and "Upload Contacts" buttons removed — "Connect" and "Import" kept as small buttons. Contacts-file parser removed from `src/lib/contacts.ts`.
- Heavy libraries (QR generator, jsQR scanner) are lazy-loaded only when opened to keep startup bundle fast; scanner CSS classes live alongside the glossy button utilities.
- ZChat is an installable PWA (manifest, service worker / offline shell) so future native wrappers can reuse the same codebase.
- Build and type-check pass as of last turn.

## Open questions & assumptions

- Calls and media transfer need real two-account testing: place a call (accept, decline, mute, camera, speaker, hold, end) and send/download a photo between accounts.
- QR add-friend flow built and verified end-to-end at the build level; real two-device camera scanning still worth a manual test.
- Web limitations to revisit in native wrappers: true loudspeaker switching (web uses per-device selection) and ringing while the app is closed (web rings only while ZChat is open).
- Group calling is the next planned upgrade after 1-on-1 is confirmed stable.