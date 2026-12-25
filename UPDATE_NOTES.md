# Update 1.1 (delta package)

Copy every file in this ZIP into your repository root, keeping the folder structure (files with the same name are replaced; nothing is deleted).
Then commit and redeploy. `package.json` now includes `firebase-admin`, so Render installs it during the build.

## New environment variables (add on Render > Environment)
| Name | Value |
|---|---|
| FIREBASE_API_KEY | web apiKey from Firebase console |
| FIREBASE_AUTH_DOMAIN | `<project>.firebaseapp.com` |
| FIREBASE_PROJECT_ID | your project id |
| FIREBASE_APP_ID | web appId |
| FIREBASE_STORAGE_BUCKET | optional |
| FIREBASE_MESSAGING_SENDER_ID | optional |
| FIREBASE_MEASUREMENT_ID | optional |
| FIREBASE_DATABASE_URL | optional |
| FIREBASE_SERVICE_ACCOUNT_JSON | SECRET: the whole service-account JSON as one line (or use FIREBASE_SERVICE_ACCOUNT_BASE64) |
| NOTIFIER_BOT_TOKEN | token of the notifier bot from BotFather (SECRET) |
| NOTIFIER_BOT_USERNAME | notifier bot username |
| WITHDRAWAL_CHANNEL_ID | channel id for withdrawal announcements (or set it in Admin) |
| SIGNUP_CHANNEL_ID | private admin channel id for new sign-ups (or set it in Admin) |
| GIFTCARD_PROVIDER | optional, default `manual` |

Existing variables that must be correct: BOT_MODE=webhook, WEBSITE_URL (exact https URL of the site, no trailing slash), TELEGRAM_SELLER_USERNAME, TELEGRAM_SUPPORT_USERNAME, bot tokens.

## One-time setup
1. Firebase console > Authentication > Sign-in method: enable Email/Password and Google. Settings > Authorized domains: add your Render domain.
2. Make the notifier bot an administrator (post permission) of both channels.
3. Redeploy. The migration `002_features.sql` runs automatically.
4. Admin panel > Branding, GST and Switches: set the site name, GST and channel ids. Admin > Bot and Service Status shows whether each bot token and webhook is healthy.

Never put the Firebase service-account key, bot tokens or any secret into a file or the repository.
