'use strict';
// Public (no login) JSON used by the landing page, the app shell and the announcement popups.
const router = require('express').Router();
const db = require('../db');
const config = require('../../config');
const brand = require('../services/brand');
const features = require('../services/features');
const { publicConfig } = require('../services/firebase');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const media = (p) => (p ? `/media/${p}` : null);

router.get('/config', wrap(async (_req, res) => {
  const [b, f, gst, methods, sounds] = await Promise.all([
    brand.get(), features.getFeatures(), features.gstSettings(),
    db.getSetting('supported_payment_methods', ['bank', 'upi']),
    db.query('SELECT event_key,file_path FROM sound_assets'),
  ]);
  res.set('Cache-Control', 'no-store');
  res.json({
    brand: { name: b.name, team: b.team, logo: b.logo, favicon: b.favicon },
    whatsapp: await require('../services/whatsapp').publicInfo(), ai: await require('../services/aiAssistant').publicInfo(),
    firebase: publicConfig(), auth: { phoneOtp: await db.getSetting('phone_otp_mode', 'off') }, livechat: await require('../services/liveChat').publicState(), site: await require('./admin6').siteSettings(), features: f, withdrawal_methods: methods,
    gst: { percent: gst.percent, withdrawal: gst.onWithdrawal, giftcard: gst.onGiftCard },
    sounds: Object.fromEntries(sounds.rows.map((r) => [r.event_key, media(r.file_path)])),
    telegram: { seller: config.bots.sellerUsername || null, support: config.bots.supportUsername || null },
    maintenance: (await db.getSetting('maintenance_mode', false)) === true,
  });
}));

// Banners: shown once per fresh visit in the browser (the client enforces that); only published + active + inside their date window.
router.get('/banners', wrap(async (_req, res) => {
  const r = await db.query(`SELECT id,title,body,link_url,button_text,image_path,audio_path,popup_seconds,skippable
    FROM banners WHERE active AND status='published' AND (starts_at IS NULL OR starts_at<=now()) AND (ends_at IS NULL OR ends_at>=now())
    ORDER BY sort_order, created_at DESC LIMIT 10`);
  res.set('Cache-Control', 'no-store');
  res.json(r.rows.map((b) => ({ id: b.id, title: b.title, body: b.body, link_url: b.link_url, button_text: b.button_text, image_url: media(b.image_path), audio_url: media(b.audio_path), seconds: b.popup_seconds, skippable: b.skippable })));
}));

router.get('/categories', wrap(async (_req, res) => {
  res.json((await db.query('SELECT category_code, category_name, base_price, eligibility_notes FROM pricing_rules WHERE active AND (active_from IS NULL OR active_from<=now()) AND (active_until IS NULL OR active_until>=now()) ORDER BY category_name')).rows);
}));
router.get('/faqs', wrap(async (_req, res) => res.json((await db.query('SELECT question,answer FROM faqs WHERE published ORDER BY sort_order, created_at LIMIT 30')).rows)));
router.get('/legal', wrap(async (_req, res) => res.json((await db.query('SELECT slug,title,summary FROM legal_pages WHERE published ORDER BY sort_order')).rows)));

// Real numbers only; the landing page hides any counter that is still zero.
router.get('/stats', wrap(async (_req, res) => {
  const q = async (sql) => Number((await db.query(sql)).rows[0].n);
  res.set('Cache-Control', 'public, max-age=300');
  res.json({
    listings: await q(`SELECT count(*) n FROM listings WHERE status IN ('approved','paid')`),
    paid_out: await q(`SELECT COALESCE(SUM(amount),0) n FROM withdrawals WHERE status='paid'`),
    withdrawals: await q(`SELECT count(*) n FROM withdrawals WHERE status='paid'`),
  });
}));

// Fields of the sell form, as configured by the admin (used by website and bot)
router.get('/listing-fields', wrap(async (_req, res) => {
  res.json((await db.query(`SELECT field_key,label,field_type,required,placeholder,help_text,options,system FROM listing_fields WHERE enabled ORDER BY sort_order`)).rows);
}));

module.exports = router;
