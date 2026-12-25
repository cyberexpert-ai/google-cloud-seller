'use strict';
// Webhook endpoints are mounted by the bots themselves (see bot/*/index.js). This router only exposes the channel list to the Mini App.
const router = require('express').Router();
const db = require('../db');

router.get('/channels', async (_req, res, next) => {
  try { res.json((await db.query('SELECT title,url FROM mandatory_channels WHERE enabled')).rows); } catch (e) { next(e); }
});
module.exports = router;
