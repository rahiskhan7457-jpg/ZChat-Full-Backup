# Project memory

## Product intent & audience

- **ZChat** — chat/communication app: sign-in, friending, text chat, voice/video calling.
- Applied schema confirms: read receipts, reactions, message edit, star, pin, delete-chat-for-me, phone lookup, direct messaging, presence, account deletion/recovery, media sharing (photo/video/files) via private storage bucket, 100 MB upload limit.
- Calling: 1-on-1 voice/video (accept, decline, mute, camera, speaker, hold, end); incoming calls ring even if app is opened after call start. Group calling is the next planned upgrade.
- Friending: phone lookup, device contact picker (Android/Chrome), QR codes ("My QR" modal + full-screen camera scanner via jsQR showing scanned profile with Chat button).

## Brand personality & voice

- Not yet inferred.

## Visual design & UX direction

- **OPPO ColorOS 7-style glossy "water-bubble" buttons** for call controls, attachments, search, QR UI. Gloss is button-only; sheen contained within each button (no white glow spill).
- QR scanner UX: full-screen from Find Friends header, "Scan QR" link in contacts, green scanline animation, bubble-style controls.
- WhatsApp-style chat patterns adopted: swipe-right-to-reply with bubble follow + fading Reply icon; quoted previews show real photo/video thumbnails with caption, or labels ("Voice message", document name, "Shared location").
- Premium QR design: brand-blue code on deep navy, high error correction, glowing gradient frame with ZChat wordmark, avatar, name, username. Scan payload unchanged (old codes still work).
- PWA presentation: installable, offline app shell; base for future Expo Android/iOS and desktop builds.

## Decisions, constraints & rationale

- Framework: **Vite + React**; entry `src/main.tsx`; `@/` → `src/`. Layout: `src/screens/`, `src/components/`, `src/context/`, `src/lib/`, `src/types/`; single sources of truth.
- Supabase backend; root `.env` with `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`.
- Schema: `profiles`, `friendships`, `messages`, `calls`, `call_signals` — all RLS-enabled, plus private media bucket and helper functions. Key migrations: authenticated-only function execution, recipient media storage policy, calls/call_signals realtime publication, phone-lookup normalization (with/without country code, excludes caller), message-update realtime broadcast.
- Call architecture: call context owns WebRTC streams, exposes `remoteStream`; overlay attaches to full-screen video or hidden audio element with autoplay.
- **WebRTC ICE fix**: signaling code for sending ICE candidates was missing (all four prior call attempts had offers but no answers/candidates); both peers now send candidates once a call starts.
- **Incoming-call ringing fallback**: polling every few seconds for missed incoming calls (realtime alert can be missed).
- Friend-finding UX: removed "Request"/"Upload File"/"Upload Contacts" buttons; kept small "Connect"/"Import" buttons; removed contacts-file parser from `src/lib/contacts.ts`.
- Heavy libraries (QR generator, jsQR) lazy-loaded. Gallery QR scan ("Scan from Photos") reuses jsQR canvas decode path on picked image files; also offered when live scan fails.
- Deep-link handling for `?add=<username>` QR/profile links — opens direct chat or Find Friends fallback.
- Real test accounts exist (Zaid Khan, Rahish Khan, "zzz", +91 numbers) used for verification.
- User directive: preserve existing code, database, and features; never rebuild from scratch or use dummy functionality.
- Build and type-check pass as of last turn.

## Open questions & assumptions

- Call connectivity unconfirmed after the ICE fix — re-test voice call between the two accounts, then video.
- Hands-on tests pending: swipe-reply feel on a real device, QR-from-photo scan on a real phone, photo send/download between accounts, live camera-to-camera QR scanning.
- Web limitations to revisit in native wrappers: true loudspeaker switching, ringing while app is fully closed.
- Group calling after 1-on-1 is stable.
- Backlog mentioned to user: Chat Lock, profile page improvements, chat Mute/Clear.