# ZOVO Seller 2.3

## Fixed
- Header showed Login and Register twice on How it works, Pricing, Features, Telegram bots, Security, FAQ and Contact. Cause: those pages did not load the shared mobile-menu CSS. New `css/nav23.css` is loaded on all marketing pages (home included).
- Admin panel: on a phone the Menu button did nothing when a page showed an error card (buttons were not bound on that screen). Fixed in `admin.js` (`bindShell`).
- Phone: the admin top bar covered the top of the open sidebar. The sidebar is now above it.
- Footer links `/telegram` now point to `/telegram-bots`.

## Added
- Sidebar close button (X) in the user app and the admin panel. Phone: closes the menu, dim backdrop, tap outside, Esc, and the menu closes after a link tap. Desktop: hides the sidebar, the Menu button brings it back (remembered).
- Admin: Back and Next bar at the bottom of every page (follows the menu order), a Back button in the top bar, Alt+Left/Right to move between pages, and a Cancel button + Esc + outside click on every pop-up form.
- Landing page: the original hero line "Turn your ... into real, withdrawable earnings" is back under the new main heading. Footer has Help center, Winners, Cookie Policy, Login and Register again, plus the 2.2 links.
- Public pages: back-to-top button, skip-to-content link, reading progress bar and Copy link on blog posts and profiles, print styles.
- Team pages: all "Demo profile" labels and notes are removed from the website (and old "(demo content)" intro text is cleaned on start). 

## Note
The 19 non-founder team members are still fictional names. They stay noindex, have no Person schema and are not in the sitemap. Replace them with real people in Admin > Company > Team Management.

## Deploy
Push, redeploy. No migration, no new environment variables.
