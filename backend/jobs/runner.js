'use strict';
// DB-backed job queue (background_jobs). Uses SKIP LOCKED so several workers can run safely.
const db = require('../db');
const { deliver } = require('../services/notify');
const { sendEmail } = require('../services/email');

const handlers = {
  deliver_notification: (p) => deliver(p.id),
  send_email: (p) => sendEmail(p),
  channel_post: (p) => (p.kind === 'withdrawal' ? require('../services/notifier').announceWithdrawal(p.id) : require('../services/notifier').announceSignup(p.id)),
};

async function tick() {
  const job = await db.tx(async (c) => {
    const j = (await c.query(`SELECT * FROM background_jobs WHERE status='queued' AND run_at<=now() ORDER BY run_at LIMIT 1 FOR UPDATE SKIP LOCKED`)).rows[0];
    if (!j) return null;
    await c.query(`UPDATE background_jobs SET status='running', attempts=attempts+1 WHERE id=$1`, [j.id]);
    return j;
  });
  if (!job) return false;
  try {
    if (!handlers[job.type]) throw new Error(`no handler ${job.type}`);
    await handlers[job.type](job.payload);
    await db.query(`UPDATE background_jobs SET status='done', last_error=NULL WHERE id=$1`, [job.id]);
  } catch (e) {
    const failed = job.attempts + 1 >= 5;
    await db.query(`UPDATE background_jobs SET status=$2, last_error=$3, run_at=now()+($4||' seconds')::interval WHERE id=$1`,
      [job.id, failed ? 'failed' : 'queued', e.message, String(30 * (job.attempts + 1))]);
  }
  return true;
}

function start(intervalMs = 2000) {
  let stopped = false; let busy = false;
  const t = setInterval(async () => {
    if (stopped || busy) return; busy = true;
    try { while (await tick()); } catch (e) { console.error('job loop', e.message); } finally { busy = false; }
  }, intervalMs);
  return () => { stopped = true; clearInterval(t); };
}

module.exports = { start, tick };
