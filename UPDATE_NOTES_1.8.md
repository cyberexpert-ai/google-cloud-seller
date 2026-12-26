# FINZO CLOUD 1.8

## What changed
1. **Gift card brands** - 325 brands (304 from your zip + 21 added by me: Paytm, PhonePe, Croma, Uber, Ola, Steam ...). ONE 1200x400 photo per brand, shared by all values. Brand photo: `gift-card-images/<brand-id>.png`, or upload in admin.
2. **Variants** - 500, 1000, 2000, 5000, 10000, 20000, 25000, 50000 + **Custom** (admin sets minimum and maximum per brand). Admin can add / edit / delete brands, change the common value list, give a brand its own list, switch Custom on/off, hide a brand, change category, description and photo.
3. **Rejection screenshot** - optional. In admin, click the "Rejection screenshot (optional)" button at the bottom-right, choose a picture, then press Reject / Refund as usual. The user sees "View admin screenshot" beside the reason. Applies to listings, bank/UPI withdrawals and gift card withdrawals.
4. **Clean URLs** - every page is its own address without `.php` (`/pricing`, `/privacy-policy`, `/explore-selling`). Old `.php` and `/legal/...` links redirect (301). The site runs on Node, so it is not PHP; the pages are separate routes.
5. **WhatsApp** (hidden until configured) - link account with a code, balance, listings, create listing with screenshot, unlink, notifications.
6. **AI assistant (Gemini)** - robot button on every page (hidden until `GEMINI_API_KEY` is set). Reads only the logged-in user's own data. Icon uploaded in Admin > Communication > AI Assistant.
7. **Logo** - the admin-set logo is sent in the welcome message of the Seller bot, Support bot and WhatsApp (PNG/JPEG logos; an SVG logo falls back to `/assets/logo-512.png`).
8. **Landing page** - 7 new long-scroll sections: brand marquee, 7-step scrolling journey, 24 feature cards, withdrawal methods, 8 security facts, channels, 10-question FAQ.

## New environment variables (Render > Environment)  - all optional
| Name | Value |
|---|---|
| `GEMINI_API_KEY` | key from https://aistudio.google.com/apikey |
| `GEMINI_MODEL` | optional, default `gemini-2.5-flash` |
| `WHATSAPP_TOKEN` | permanent access token (System User token) |
| `WHATSAPP_PHONE_NUMBER_ID` | Phone number ID from Meta |
| `WHATSAPP_VERIFY_TOKEN` | any long random text you invent |
| `WHATSAPP_APP_SECRET` | App secret from Meta app settings |
| `WHATSAPP_BUSINESS_NUMBER` | your WhatsApp number, digits only with country code (for the Open WhatsApp button) |
Without these, nothing about WhatsApp or the assistant is shown anywhere.

## WhatsApp setup, step by step (do this later, when you want it live)
1. Go to https://developers.facebook.com > My Apps > Create App > type **Business**.
2. In the app, add the product **WhatsApp**. Connect or create a Meta Business account.
3. WhatsApp > API Setup: note the **Phone number ID**. (Meta gives a free test number first; add your own number later under "Add phone number".)
4. Create a permanent token: business.facebook.com > Settings > Users > System users > Add (Admin) > Add assets (your app, full control) > Generate token with `whatsapp_business_messaging` and `whatsapp_business_management`. Copy it into `WHATSAPP_TOKEN`.
5. App settings > Basic > copy **App secret** into `WHATSAPP_APP_SECRET`.
6. Invent a long random string, put it in `WHATSAPP_VERIFY_TOKEN`.
7. Put the Phone number ID in `WHATSAPP_PHONE_NUMBER_ID`, your number in `WHATSAPP_BUSINESS_NUMBER`. Save on Render; it redeploys.
8. Meta > WhatsApp > Configuration > Webhook > Edit: Callback URL `https://YOUR-SITE/webhooks/whatsapp`, Verify token = your `WHATSAPP_VERIFY_TOKEN` > Verify and save. Then **Manage** > subscribe to the field **messages**.
9. Admin > Communication > WhatsApp should show everything ticked and "Live".
10. Test: website > Profile > Connect WhatsApp > send the 8-digit code to your number.
11. Going public: finish Meta business verification and app review (Live mode). Until then only test numbers can chat. A user must write first; Meta only allows free-form replies within 24 hours of the user's last message, so status notifications to a user who has been silent for more than 24h may not be delivered unless you add approved message templates (not included).
12. WhatsApp profile picture / name are set in Meta Business Manager (the API cannot set them here). The logo is sent as a picture in the welcome message instead. The same applies to Telegram: set the bot picture in @BotFather > /setuserpic.

## Gemini setup
Create a key in Google AI Studio, set `GEMINI_API_KEY` on Render. Then Admin > Communication > AI Assistant: upload the robot icon, set limits, welcome text, extra instructions. Free-tier keys have quotas; if exceeded, users see "assistant is busy".

## Not covered / honest limits
- "20000+ features" was not possible. See the delivery message for what was really added.
- Not tested against real Meta, Google, Firebase, Telegram or Render. Tested: migrations 001-008 on PostgreSQL 16 (twice), brand/variant/custom logic on a real DB, WhatsApp webhook signature + flow (Graph calls stubbed), assistant tool loop (Gemini stubbed), page routes and redirects over HTTP, browser checks of landing, widget, user gift store and admin brand manager (mocked API).
- The rejection-screenshot upload route (admin5.js) could not be run end-to-end here (multer is not installed in the test sandbox); the admin page and request format were tested, the server part was reviewed and syntax-checked only.
