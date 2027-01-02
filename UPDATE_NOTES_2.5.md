# ZOVO Seller 2.5

- Support bot / support context: fixed an SQL "ambiguous column" error (withdrawals join) that caused "Something went wrong".
- Seller bot: main items with several actions (Sell, My Listings, Balance, Payout, Gift Cards) open a sub menu; other main buttons disappear until "Back to Menu". Opening any menu/command deletes the bot's earlier messages and the user's command (purchase codes are kept). Support bot also clears old messages.
- Web: gift card brand images never break (server fallback + generated card; client placeholder for any failed image).
- Gift card withdrawal and gift card purchase pages are now real steps with their own address (brand -> value -> confirm; card -> quantity), step bar, Back link, browser Back works.
- Founder page (/team/tanay-sardar): executive profile with 3D hero, 945-entry / 40-category searchable technology catalog (not a mastery count), competencies flip cards, leadership, company, projects, journey, planned org structure, vision, stats (verified only), biography download, print, Person + Organization JSON-LD.
- WhatsApp: transactions, support ticket, my tickets, live chat; unlink removed (no logout).
- New env vars: none.
Not tested for real: Telegram, WhatsApp, Firebase, multer uploads, payments/providers.
