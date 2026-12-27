# ZOVO Seller 1.9 (update notes)

## Sign-in bug: "Sign-in token is invalid or expired"
Cause: the server asked Firebase to also check "was this session revoked", which needs a working service-account key. When the key was missing, wrong or deleted (you must delete the leaked one), every login failed with that one message.
Fix: login now verifies the token with the project id and Google's public certificates only. The service-account key is optional. If a token is rejected, the message says why (expired, wrong Firebase project, clock wrong, service not configured) and the Render log shows `[firebase] token rejected: reason=...` (never the token).
Admin > Sign-in and site options shows the Firebase status.

Still check on Render: `FIREBASE_SERVICE_ACCOUNT_JSON` (new key) OR `FIREBASE_PROJECT_ID`; and in Firebase console > Authentication > Settings > Authorized domains must contain your Render domain.

## New
- Name ZOVO Seller, new original logo, icons, share image and 5 regenerated videos (+ brand-intro video). Made in India, Presented by Clickdev Inc. in every footer.
- Mobile landing header: logo + name left, three-line menu right (Login and Register inside). Desktop unchanged.
- Live chat for everyone (no login), admin inbox, WhatsApp support button (admin sets the number). AI tab stays when Gemini is on.
- Team: /team and one page per person. Admin > Company > Team (photo optional, kept at its own size, publish toggle, bulk publish).
- Optional phone OTP through Firebase (Admin > Sign-in and site options).
- Pages: /about /team /help-center (+ one page per answer) /gift-cards (+ one page per brand and amount) /glossary /safety-tips /changelog /live-chat /status /site-map.
- Landing: 565 generated sections (first 10 inline, rest load on scroll).
- New login/register design. 325 gift card images redone in the sample style with brand colours.
- Optional "Supported by" footer line (text only, off by default).

## Environment variables
No new required variables. Optional: FIREBASE_PROJECT_ID, FIREBASE_CHECK_REVOKED.
