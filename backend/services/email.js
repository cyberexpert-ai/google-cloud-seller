'use strict';
const nodemailer = require('nodemailer');
const config = require('../../config');
const db = require('../db');

let transport = null;
function getTransport() {
  if (!config.email.host) return null;
  if (!transport) {
    transport = nodemailer.createTransport({
      host: config.email.host, port: config.email.port, secure: config.email.port === 465,
      auth: config.email.user ? { user: config.email.user, pass: config.email.pass } : undefined,
    });
  }
  return transport;
}

// Logs honestly: status is 'sent' only if SMTP accepted the message.
async function sendEmail({ userId, to, subject, text }) {
  const log = await db.query(
    `INSERT INTO email_logs(user_id,to_email,subject) VALUES ($1,$2,$3) RETURNING id`, [userId || null, to, subject]);
  const t = getTransport();
  if (!t) {
    await db.query(`UPDATE email_logs SET status='skipped', error='SMTP not configured' WHERE id=$1`, [log.rows[0].id]);
    if (!config.isProd) console.log(`[email:dev] to=${to} subject=${subject}\n${text}`);
    return false;
  }
  try {
    await t.sendMail({ from: config.email.from, to, subject, text });
    await db.query(`UPDATE email_logs SET status='sent' WHERE id=$1`, [log.rows[0].id]);
    return true;
  } catch (e) {
    await db.query(`UPDATE email_logs SET status='failed', error=$2 WHERE id=$1`, [log.rows[0].id, e.message]);
    throw e;
  }
}
module.exports = { sendEmail };
