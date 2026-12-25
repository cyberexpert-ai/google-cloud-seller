'use strict';
// Background worker: processes the PostgreSQL-backed job queue (notifications, emails) without serving HTTP.
// On Render run it as a separate worker service and set RUN_JOBS_IN_WEB=false on the web service.
const db = require('./db');
const jobs = require('./jobs/runner');

const stop = jobs.start();
console.log('FINZO CLOUD worker started');
const shutdown = async (sig) => { console.log(`${sig} received, worker stopping`); stop(); await db.pool.end(); process.exit(0); };
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
