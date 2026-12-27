'use strict';
// Generated reference content for the help center, brand pages, glossary and landing "explore" blocks.
// Everything is derived from real platform behaviour or from the live brand catalogue, so it stays correct when the admin edits brands.
const inr = (n) => '\u20B9' + Number(n).toLocaleString('en-IN');

/** 12 questions for a brand page. b = brand row, site = site name, denoms = fixed amounts. */
function brandFaq(b, site, denoms) {
  const a = denoms.map(inr).join(', ');
  const custom = b.custom_enabled ? `Yes. Besides the fixed amounts you can enter your own amount between ${inr(b.custom_min)} and ${inr(b.custom_max)}.` : 'This brand sells the fixed amounts only.';
  return [
    [`What is a ${b.name} gift card?`, `A ${b.name} gift card is a prepaid code or voucher for ${b.name}. On ${site} you pay for it from your wallet balance and the code appears in your account.`],
    [`How do I get a ${b.name} gift card on ${site}?`, `Log in, open Gift Cards, choose ${b.name} and pick an amount. The price is shown before you confirm and the amount is taken from your wallet.`],
    [`Which ${b.name} amounts can I choose?`, `The fixed amounts are ${a}. ${custom}`],
    [`Can I enter a custom ${b.name} amount?`, custom],
    [`Where do I see my ${b.name} code?`, 'Open My Gift Cards in your account after the order completes. Only you can see the code.'],
    [`Is my ${b.name} code kept safe?`, `Codes are stored encrypted and shown only to the account that owns the order. ${site} staff never ask you to share a code.`],
    [`What if my ${b.name} order fails?`, 'If the provider cannot complete the order, the amount returns to your wallet exactly once. An order is never shown as successful until it is confirmed.'],
    [`How long does a ${b.name} order take?`, 'Most orders complete in moments. If the provider is slow the order stays in processing and is finished or refunded automatically, so you do not need to order twice.'],
    [`Where can I use a ${b.name} gift card?`, `Where and how it can be used is decided by ${b.name}. Read the brand's own terms that come with the code before you buy.`],
    [`Does a ${b.name} gift card expire?`, `The validity period is set by ${b.name}. Check the terms for your code and use it before it expires.`],
    [`Can I share or resell my ${b.name} code?`, 'Treat the code like cash. Anyone who has it can spend it, so share it only with someone you trust and never post it publicly.'],
    [`What category is ${b.name} in?`, `${b.name} is listed under ${b.category || 'Shopping'} on ${site}. You can browse every brand in that category from the Gift Cards page.`],
  ];
}
/** 6 questions for one brand + amount page. */
function denomFaq(b, amount, site) {
  const m = inr(amount);
  return [
    [`How much does a ${m} ${b.name} gift card cost?`, `The amount is taken from your wallet and the price is shown on the order screen before you confirm.`],
    [`Can I buy more than one ${m} ${b.name} card?`, 'Open the brand page and set the quantity if the brand allows more than one per order. Each card has its own code.'],
    [`How do I pay for a ${m} ${b.name} card?`, `Use your ${site} wallet balance. Earn balance by selling, then spend it on gift cards or withdraw it to bank or UPI.`],
    [`Is a ${m} ${b.name} card instant?`, 'Delivery follows the provider. The code is shown in your account once the provider confirms the order.'],
    [`What if I enter the wrong ${b.name} amount?`, 'Check the order summary before you confirm. After an order completes the code cannot be exchanged by the site, because the provider has already issued it.'],
    [`Who can see my ${m} ${b.name} code?`, 'Only the account that placed the order. Codes are encrypted at rest.'],
  ];
}
const GLOSSARY = [
  ['Wallet', 'Your balance on the platform. Sales are credited here and withdrawals or gift cards are paid from it.'],
  ['Listing', 'One submission you make for sale, with a screenshot and its details.'],
  ['Listing ID', 'The unique reference given to each listing. Quote it to support.'],
  ['Pending review', 'The listing is waiting in the queue for an admin to check it.'],
  ['Approved', 'The listing passed review and its price is confirmed.'],
  ['Rejected', 'The listing did not meet the rules. A reason is shown, and sometimes a screenshot from the reviewer.'],
  ['Paid', 'The amount for a listing has been credited to your wallet.'],
  ['Withdrawal', 'Moving wallet balance out to a bank account, a UPI ID or a gift card.'],
  ['UPI', 'Unified Payments Interface, the instant payment system used across India. You can withdraw to a UPI ID.'],
  ['UPI ID', 'The address that looks like name@bank which you give to receive a UPI payment.'],
  ['IFSC', 'An 11-character code that identifies a bank branch in India. It is needed for a bank withdrawal.'],
  ['Bank transfer', 'A payout to your bank account using your account number and IFSC.'],
  ['Gift card', 'A prepaid code for a brand. You can pay for one from your wallet.'],
  ['Denomination', 'A fixed amount a gift card is sold in, for example \u20B9500 or \u20B91,000.'],
  ['Custom amount', 'An amount you type yourself within the range the brand allows.'],
  ['Provider', 'The company that issues the gift card code on our behalf.'],
  ['Processing', 'A status that means the request was sent and the final answer has not arrived yet.'],
  ['Refund to wallet', 'When an order fails, the amount is returned to your wallet once.'],
  ['Idempotency', 'A safety rule so that a double click or a retry never creates a second order.'],
  ['Notification', 'A message about your account sent in the app and, if you chose, on Telegram or WhatsApp.'],
  ['Telegram Mini App', 'The website running inside Telegram so you can use your account without leaving the chat.'],
  ['Seller bot', 'The Telegram bot that helps you sell and track listings.'],
  ['Support bot', 'The Telegram bot that opens support tickets.'],
  ['Live chat', 'Chat with a person on the website. It works without logging in.'],
  ['AI assistant', 'An automated helper that answers questions and can look up your own account data when you are logged in.'],
  ['Firebase', 'The sign-in service used for email, Google and phone verification.'],
  ['OTP', 'A one-time code sent to your phone. Never share it with anyone.'],
  ['Phone verification', 'Proving that a phone number belongs to you with an SMS code. The admin can require it.'],
  ['Email verification', 'Opening the link we email you to confirm the address is yours.'],
  ['Two-step safety', 'Extra checks such as OTP or a verified phone that protect an account.'],
  ['Session', 'The period during which your browser stays logged in.'],
  ['CSRF', 'A web attack where another site tries to act as you. Every state-changing request here carries a secret token to block it.'],
  ['Encryption at rest', 'Sensitive data such as gift codes and payout details is stored in encrypted form.'],
  ['AES-256-GCM', 'The strong encryption method used to protect codes and payout details.'],
  ['Argon2id', 'A password hashing method that makes stolen password data very hard to crack.'],
  ['Rate limit', 'A cap on how many requests can be made in a short time, to stop abuse.'],
  ['Audit log', 'A record of what admins did, kept for accountability.'],
  ['Referral', 'Inviting a friend with your code. Rewards follow the rules shown in your account.'],
  ['Giveaway', 'A draw with prizes. Winners may be shown on the winners page.'],
  ['GST', 'Goods and Services Tax. Where it applies it is shown as a separate line before you confirm.'],
  ['Fee', 'A charge shown before you confirm. There are no hidden deductions.'],
  ['KYC', 'Identity checks some payment partners require. We never ask for passwords or OTPs.'],
  ['Screenshot proof', 'The image you upload when you submit a listing.'],
  ['Rejection screenshot', 'An optional image an admin attaches to explain a rejection.'],
  ['Dashboard', 'Your home screen inside the account, with balance and recent activity.'],
  ['Statement', 'A downloadable record of your wallet movements.'],
  ['Export', 'Downloading your data as a CSV file.'],
  ['Bulk upload', 'Submitting many listings at once from a CSV.'],
  ['Duplicate check', 'A safety check that stops the same listing from being submitted twice.'],
  ['Status history', 'The timeline of everything that happened to a listing.'],
  ['Announcement', 'A notice from the team shown on the site or in the app.'],
  ['Maintenance mode', 'A short period when the site is paused for updates.'],
  ['Brand colour', 'The main colour of a gift card brand, used on its card artwork.'],
  ['Made in India', 'The platform is built and operated in India.'],
  ['Clickdev Inc.', 'The studio that presents and builds the platform.'],
  ['Founder', 'The person who started the company. Details are on the team page.'],
  ['Admin panel', 'The private area where the team reviews listings, pays out and manages the site.'],
  ['Reviewer', 'A team member who checks listings against the rules.'],
  ['Payout', 'The money sent out to you after a withdrawal is confirmed.'],
  ['Confirmation', 'The proof that a payout or gift card order really completed. We never mark one successful without it.'],
  ['Webhook', 'An automatic message from one system to another, for example from Telegram to this site.'],
  ['Cookie', 'A small file that keeps you logged in. You can manage cookie consent from the banner.'],
  ['Cookie consent', 'Your choice about optional cookies.'],
  ['Privacy policy', 'The page that explains what data we keep and why.'],
  ['Terms and Conditions', 'The rules for using the platform.'],
];
const SAFETY = [
  ['Never share an OTP', 'No genuine member of the team will ask for an OTP, a password or a private key. If someone does, it is a scam.'],
  ['Use only the official site', `Check the address bar before you log in and never log in from a link sent by a stranger.`],
  ['Keep gift card codes private', 'A gift card code is the same as cash. Do not post it or send it to people you do not know.'],
  ['Verify your phone', 'A verified phone number makes it much harder for someone else to take over your account.'],
  ['Use a strong password', 'Use a long, unique password that you do not use anywhere else.'],
  ['Log out on shared devices', 'If you used a public computer, log out when you finish.'],
  ['Check payout details twice', 'Re-read the UPI ID, account number and IFSC before you confirm a withdrawal.'],
  ['Be careful with screenshots', 'Hide anything private that is not needed before you upload a screenshot.'],
  ['Report anything odd', 'Use live chat or the Support bot at once if something looks wrong on your account.'],
  ['Beware of fake support', 'Support only contacts you from the official channels shown on this site.'],
  ['Update your phone and browser', 'Updates close security holes that scammers use.'],
  ['Do not rush', 'Scammers create pressure. Take a moment before you pay or share anything.'],
];
const CHANGELOG = [
  ['ZOVO Seller 1.9', ['New name, logo and look: ZOVO Seller, made in India and presented by Clickdev Inc.', 'Live chat that works without logging in', 'Team and founder pages, one page per person', 'Phone OTP verification that the admin can switch on', 'Help center, gift card brand pages, glossary and safety tips', 'New gift card artwork in each brand\'s own colours']],
  ['Release 1.8', ['325 gift card brands with variants and a custom amount', 'Optional screenshot when an admin rejects something', 'WhatsApp listing creation (when set up)', 'AI assistant for your own account data']],
  ['Release 1.7', ['Gift card store, separate legal pages, SEO pages and guides']],
  ['Release 1.6', ['Gift card withdrawals through a provider, verified before success']],
];
module.exports = { brandFaq, denomFaq, GLOSSARY, SAFETY, CHANGELOG, inr };
