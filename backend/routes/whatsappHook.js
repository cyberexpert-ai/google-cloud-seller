'use strict';
// WhatsApp webhook. Mounted BEFORE express.json because the signature is checked against the raw body.
const router = require('express').Router();
const express = require('express');
const wa = require('../services/whatsapp');

router.get('/', (req, res) => {
  const c = wa.configured() ? wa.verifyChallenge(req.query) : null;
  if (c === null) return res.sendStatus(403);
  res.type('text/plain').send(c);
});
router.post('/', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => {
  if (!wa.configured()) return res.sendStatus(404);
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!wa.verifySignature(raw, req.get('x-hub-signature-256'))) return res.sendStatus(401);
  let body; try { body = JSON.parse(raw.toString('utf8')); } catch { return res.sendStatus(400); }
  res.sendStatus(200); // answer fast; WhatsApp retries slow webhooks
  wa.handleWebhook(body).catch((e) => console.error('[whatsapp] webhook failed:', e.message));
});
module.exports = router;
