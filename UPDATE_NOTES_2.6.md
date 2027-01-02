# ZOVO Seller 2.6

- Bots: each new reply deletes the bot's previous messages (a reply replaces the old one); the user's menu command is deleted too. Purchase-code messages are kept.
- Seller bot: Browse Gift Cards fixed (brands are paged, 8 per page; before, hundreds of buttons in one message were refused by Telegram). Emojis on all menu buttons and commands. Referral message with copy-able link and share buttons (Telegram, WhatsApp, email).
- /start sends a new welcome picture (assets/welcome-seller.png, welcome-support.png). Admin can override with settings bot_welcome_image_seller / bot_welcome_image_support (a path such as /assets/x.png).
- Website: Referrals page has Copy link/Copy code, WhatsApp, Telegram, Email, SMS and "More apps" (device share sheet).
- Website AI assistant: unexpected errors now return a calm message and are logged as "[ai] unexpected failure"; Gemini thinking disabled (it could use up the answer budget), one automatic retry.
- Favicon: /favicon.ico, 48/96/192 PNG, SVG, apple-touch icon and web manifest on every page; WebSite alternateName.
- WhatsApp: emoji menu. Support + seller are one bot (balance, listings, sell, transactions, tickets, live chat).
- New env vars: none.
