# FINZO CLOUD update 1.3 (apply on top of 1.2)
No new environment variables. One new migration (004_filestore.sql) runs automatically at start.

New / changed:
- Landing page: "Demo" section with a 15 s animated dashboard demo video (webm/mp4 + poster; sample data, not a recording of the live app) and a "States" section (success / failed / progress / rewards animations).
- frontend/public/css/anim.css: 78 keyframes, 113 CSS classes (a-* entrance/loop/state animations + utilities). Linked from landing, app and admin.
- Uploaded files (listing screenshots, payment proofs, media, avatars) are now also stored in the database (new migration 004_filestore.sql, table file_store) and restored at startup, so they survive Render free-plan restarts. Uses database space (Supabase free = 500 MB).
- Legal pages: 25 -> 59 templates (seeded at startup if missing; edit in Admin -> Legal pages; have a lawyer review them).
- IFSC check on bank payout details (backend/services/ifsc.js, public Razorpay IFSC directory). If unreachable it falls back to format check. Set IFSC_LOOKUP=off to disable. Not tested against the live directory.

Not tested end-to-end: real server, Firebase, Telegram bots, provider adapters.
