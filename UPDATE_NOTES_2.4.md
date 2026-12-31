# ZOVO Seller 2.4

1. Telegram webhook 404 fixed. The 2.2 catch-all HTML 404 answered every method, so Telegram POSTs to /telegram/<bot>/<hash> got 404. It now handles only GET/HEAD.
2. Seller bot: sign up with name + email + password inside the chat (/register), verification link is emailed, then tap "I have verified my email" to link Telegram. Log in with email + password (/login). Password messages are deleted from the chat, attempts are rate limited, passwords are never logged.
3. No logout in the bot: once linked, the Telegram account stays linked.
4. New env vars: none.

Files: backend/routes/seoRoutes.js, bot/authFlow.js (new), bot/seller/index.js, tests/v24.db.test.js (new), package.json.
Bot sign-up state is in memory: if Render restarts mid-flow, use /login after verifying your email.
