# Project memory

## Product intent & audience

- **ZChat** — a chat/communication app: sign-in, friending, text chat, and calling (voice/video).
- Core features confirmed by applied schema: read receipts, reactions, message edit, star, pin, delete-chat-for-me, phone lookup, direct messaging, presence, account deletion/recovery, and media sharing (photo/video/files) via a private storage bucket with 100 MB upload limit.
- Calling scope: 1-on-1 voice/video with accept, decline, mute, camera on/off, speaker, hold, end; incoming calls ring even when the app is opened after a call started. Group calling identified as the next upgrade.
- Friending flows: phone-number lookup, device contact picker (Android/Chrome), and QR codes — "My QR" modal plus full-screen camera QR scanner (jsQR) showing the scanned person's profile with a Chat button.

## Brand personality & voice

- Not yet inferred.

## Visual design & UX direction

- **OPPO ColorOS 7-style glossy "water-bubble" buttons** across call controls, chat attachments, search, and QR UI. Glossy effects are button-only; the sheen layer is now contained within each button (buttons are positioning contexts) to prevent white glow spilling onto the page.
- QR scanner UX: opened full-screen from Find Friends header and a "Scan QR" link in contacts; green scanline animation and bubble-style controls.
- PWA presentation: installable with home-screen icon and offline app shell; intended as base for future Expo Android/iOS and desktop builds.

## Decisions, constraints & rationale

- Framework: **Vite + React**; standard entry at `src/main.tsx`; `@/` alias → `src/`, all files under `src/`.
- Source layout: `src/screens/`, `src/components/`, `src/context/`, `src/lib/`, `src/types/`; single sources of truth, no duplicates.
- Supabase backend; `.env` at project root with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- Schema: five tables — `profiles`, `friendships`, `messages`, `calls`, `call_signals` — all RLS-enabled, plus private media bucket and helper functions. Key migrations: authenticated-only function execution, recipient media storage policy, calls/call_signals realtime publication, phone-lookup normalization (works with or without country code — important for 10-digit Indian numbers), message-update realtime broadcast.
- Call architecture: call context owns WebRTC streams and exposes `remoteStream`; overlay attaches it to full-screen video or hidden audio element with automatic playback.
- Friend-finding UX: "Request", "Upload File", "Upload Contacts" buttons removed — "Connect" and "Import" kept as small buttons; contacts-file parser removed from `src/lib/contacts.ts`.
- Heavy libraries (QR generator, jsQR) lazy-loaded on open to keep startup bundle fast.
- Installable PWA (manifest, service worker) so future native wrappers reuse the codebase.
- Real test accounts exist in the database (e.g. Zaid Khan, Rahish Khan, "zzz", +91 numbers) and were used for verification; phone matching confirmed for both no-country-code and formatted inputs (the function excludes the caller, so it returns empty only when unauthenticated).
- Recent fixes: white-glow containment on glossy buttons; deep-link handling for `?add=<username>` profile links/QR codes — opening such a link finds the person and opens a chat directly (or Find Friends if no match).
- User directive: preserve existing code, database, and features; never rebuild from scratch or use dummy functionality.
- Build and type-check pass as of last turn.

## Open questions & assumptions

- Hands-on two-device tests still needed by the user: full call walkthrough (accept, decline, mute, camera, speaker, hold, end), photo send/download between accounts, and real camera-to-camera QR scanning.
- Web limitations to revisit in native wrappers: true loudspeaker switching and ringing while the app is closed (web rings only while open).
- Group calling is the next planned upgrade after 1-on-1 is confirmed stable.