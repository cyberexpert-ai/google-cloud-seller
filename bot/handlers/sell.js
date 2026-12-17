const fs = require('fs');
const path = require('path');
const { MENU, Markup, cancelRow } = require('../keyboards');
const { setState, getState, clear, show, fail, ack, HTML } = require('../state');
const listings = require('../../backend/services/listings');
const pricing = require('../../backend/services/pricing');
const attachments = require('../../backend/services/attachments');
const settings = require('../../backend/services/settings');
const auth = require('../../backend/services/auth');
const { AppError } = require('../../backend/errors');
const { esc, money } = require('../../backend/services/util');
const v = require('../../backend/validators');

const STEPS = ['screenshot', 'name', 'description', 'category', 'date', 'age', 'details'];
const LABEL = { screenshot: 'Screenshot', name: 'Project name', description: 'Description', category: 'Service type', date: 'Creation date', age: 'Service age', details: 'Service details' };
const SECURITY = 'Never send passwords, OTP codes, 2FA keys, recovery codes, API keys or private keys. We never ask for them. Hide or crop anything sensitive in your screenshot.';
const EXAMPLE = path.join(__dirname, '..', '..', 'frontend', 'assets', 'example-screenshot.png');

async function webLink(page) {
  const base = await settings.get('website_url');
  return base ? `${base}/${page}` : null;
}

async function sellMenu(ctx) {
  await clear(ctx);
  await ctx.reply('How would you like to sell?', Markup.inlineKeyboard([
    [Markup.button.callback('Sell Through Bot', 'sell:bot')],
    [Markup.button.callback('Sell Through Website', 'sell:web')],
  ]));
}

async function ask(ctx, st) {
  const n = STEPS.indexOf(st.step) + 1;
  const head = `<b>Step ${n}/${STEPS.length}: ${LABEL[st.step]}</b>\n\n`;
  const kb = Markup.inlineKeyboard([cancelRow()]);
  const prompts = {
    screenshot: `Upload a screenshot of your Google Cloud console that clearly shows the <b>project name</b>, the <b>service</b> and its <b>creation date</b>.\n\n${SECURITY}`,
    name: 'Send the project or service name (3-120 characters).',
    description: 'Describe the Google Cloud project or service you are offering (10-1000 characters).',
    date: `Send the service creation date as <b>YYYY-MM-DD</b> (for example 2026-01-31).\nMaximum eligible age: <b>${(st.maxAge)}</b> day(s).`,
    age: 'How old is the service or project, in days? Send a number (0 means created today).',
    details: `Send the requested service details (what is included, region, configuration, etc.).\n\n${SECURITY}`,
  };
  if (st.step === 'screenshot' && fs.existsSync(EXAMPLE)) {
    await ctx.replyWithPhoto({ source: fs.createReadStream(EXAMPLE) }, { caption: 'Example: the project name, service and creation date must be visible.' }).catch(() => {});
  }
  if (st.step === 'category') {
    const cats = await pricing.categories();
    st.cats = cats;
    await setState(ctx, st);
    return ctx.reply(head + 'Choose the service type.', { ...HTML, ...Markup.inlineKeyboard([...cats.map((c, i) => [Markup.button.callback(c, `sell:cat:${i}`)]), cancelRow()]) });
  }
  return ctx.reply(head + prompts[st.step], { ...HTML, ...kb });
}

async function startSingle(ctx) {
  const st = { flow: 'single', step: 'screenshot', data: {}, maxAge: Number(await settings.get('max_listing_age_days')) };
  if (!(await settings.get('submissions_open'))) return ctx.reply('Submissions are temporarily closed. Please try again later.');
  await setState(ctx, st);
  return ask(ctx, st);
}

async function preview(ctx, st) {
  const d = st.data;
  st.step = 'preview';
  st.editing = false;
  await setState(ctx, st);
  const q = await pricing.calculate(d.category, d.age_days);
  const text = `<b>Review your submission</b>\n\n` +
    `Screenshot: attached\nProject name: ${esc(d.project_name)}\nService type: ${esc(d.category)}\nCreated: ${esc(d.creation_date)} (${d.age_days} day(s) old)\n` +
    `Description: ${esc(d.description)}\nDetails: ${esc(d.details)}\n\n` +
    `<b>Calculated payment: ${q.configured ? money(q.amount) : 'to be set by admin'}</b>`;
  return ctx.reply(text, { ...HTML, ...Markup.inlineKeyboard([
    [Markup.button.callback('Confirm Submission', 'sell:confirm')],
    [Markup.button.callback('Edit Details', 'sell:edit')],
    cancelRow(),
  ]) });
}

async function advance(ctx, st) {
  if (st.editing && st.step === 'date') st.step = 'age';
  else if (st.editing) return preview(ctx, st);
  else if (st.step === STEPS[STEPS.length - 1]) return preview(ctx, st);
  else st.step = STEPS[STEPS.indexOf(st.step) + 1];
  await setState(ctx, st);
  return ask(ctx, st);
}

async function download(ctx, fileId) {
  const link = await ctx.telegram.getFileLink(fileId);
  const r = await fetch(link.href);
  if (!r.ok) throw new AppError('Could not download the file. Please try again.');
  return Buffer.from(await r.arrayBuffer());
}

async function handleSingle(ctx, st) {
  const m = ctx.message;
  const d = st.data || (st.data = {});
  const txt = (m.text || '').trim();
  try {
    switch (st.step) {
      case 'screenshot': {
        let f = null;
        if (m.photo) f = m.photo[m.photo.length - 1];
        else if (m.document && /^image\//.test(m.document.mime_type || '')) f = m.document;
        if (!f) return ctx.reply('Please send the screenshot as a photo or image file.');
        if (f.file_size > attachments.MAX_BYTES) return ctx.reply('That image is too large (max 5 MB).');
        const a = await attachments.saveBuffer(ctx.state.user.id, await download(ctx, f.file_id));
        d.attachment_id = a.id;
        break;
      }
      case 'name':
        if (txt.length < 3 || txt.length > 120) return ctx.reply('Project name must be 3-120 characters.');
        if (v.containsSecret(txt)) return ctx.reply(SECURITY);
        d.project_name = txt;
        break;
      case 'description':
        if (txt.length < 10 || txt.length > 1000) return ctx.reply('Description must be 10-1000 characters.');
        if (v.containsSecret(txt)) return ctx.reply(SECURITY);
        d.description = txt;
        break;
      case 'date': {
        const dt = v.parseDate(txt);
        if (!dt) return ctx.reply('Please send a valid date like 2026-01-31.');
        const age = v.ageInDays(dt);
        const max = Number(await settings.get('max_listing_age_days'));
        if (age < 0) return ctx.reply('The creation date cannot be in the future.');
        if (age > max) return ctx.reply(`Services older than ${max} day(s) are not eligible. This one is ${age} day(s) old, so it cannot be listed.`);
        d.creation_date = dt.toISOString().slice(0, 10);
        d.age_days = age;
        break;
      }
      case 'age': {
        if (!/^\d{1,3}$/.test(txt)) return ctx.reply('Please send the age as a whole number of days.');
        if (Number(txt) !== d.age_days) return ctx.reply(`Based on the creation date you gave, the service is ${d.age_days} day(s) old. Please send ${d.age_days} to confirm, or use Edit Details later to correct the date.`);
        break;
      }
      case 'details':
        if (txt.length < 3 || txt.length > 2000) return ctx.reply('Details must be 3-2000 characters.');
        if (v.containsSecret(txt)) return ctx.reply(SECURITY);
        d.details = txt;
        break;
      default: return null;
    }
    st.data = d;
    return advance(ctx, st);
  } catch (e) { return fail(ctx, e); }
}

async function startBulk(ctx) {
  const max = await settings.get('max_bulk_rows');
  const age = await settings.get('max_listing_age_days');
  await setState(ctx, { flow: 'bulk' });
  return ctx.reply(
    `<b>Bulk listing</b>\n\nSend a CSV/text file, or paste lines in this format:\n\n<code>Project Name, Service Type, Creation Date, Description</code>\n\nExample:\n<code>demo-analytics-01, BigQuery, 2026-01-10, New project with a BigQuery dataset</code>\n\n` +
    `Rules: up to ${max} rows, dates as YYYY-MM-DD, services no older than ${age} day(s). Service type must be one of: ${(await pricing.categories()).join(', ')}.\n\n${SECURITY}`,
    { ...HTML, ...Markup.inlineKeyboard([cancelRow()]) });
}

async function handleBulk(ctx) {
  const m = ctx.message;
  try {
    let text = m.text || '';
    if (m.document) {
      if (m.document.file_size > 200000) return ctx.reply('That file is too large.');
      if (!/\.(csv|txt)$/i.test(m.document.file_name || '') && !/^text\//.test(m.document.mime_type || '')) return ctx.reply('Please send a .csv or .txt file, or paste the lines as text.');
      text = (await download(ctx, m.document.file_id)).toString('utf8');
    } else if (!text) return ctx.reply('Send a CSV/text file or paste the lines.');
    const r = await listings.createBulk({ userId: ctx.state.user.id, source: 'bot', text });
    await clear(ctx);
    const errs = r.errors.slice(0, 8).map((e) => `Line ${e.line}: ${esc(e.reason)}`).join('\n');
    return ctx.reply(`<b>Bulk submission result</b>\n\nTotal submitted: ${r.total}\nValid entries: ${r.valid}\nInvalid entries: ${r.invalid}\nDuplicate entries: ${r.duplicates}` +
      (r.created.length ? `\n\nListing IDs: ${r.created.slice(0, 15).join(', ')}${r.created.length > 15 ? ' ...' : ''}` : '') + (errs ? `\n\n${errs}${r.errors.length > 8 ? '\n...' : ''}` : ''), HTML);
  } catch (e) { return fail(ctx, e); }
}

module.exports = (bot) => {
  bot.hears(MENU.sell, sellMenu);
  bot.action('sell:bot', async (ctx) => { await ack(ctx); await show(ctx, 'Choose a listing type:', Markup.inlineKeyboard([[Markup.button.callback('Single Listing', 'sell:single')], [Markup.button.callback('Bulk Listing', 'sell:bulk')]])); });
  bot.action('sell:web', async (ctx) => {
    await ack(ctx);
    const base = await settings.get('website_url');
    if (!base) return ctx.reply('The website is not available yet. Please sell through the bot for now.');
    const code = await auth.createLoginCode(ctx.state.user.id);
    return ctx.reply('Open the website below. This sign-in link works once and expires in 5 minutes.', Markup.inlineKeyboard([[Markup.button.url('Open Submit Page', `${base}/login.html?code=${code}&next=submit.html`)]]));
  });
  bot.action('sell:single', async (ctx) => { await ack(ctx); await startSingle(ctx); });
  bot.action('sell:bulk', async (ctx) => { await ack(ctx); await startBulk(ctx); });
  bot.action(/^sell:cat:(\d+)$/, async (ctx) => {
    const st = getState(ctx);
    if (st.flow !== 'single' || st.step !== 'category') return ack(ctx, 'Session expired');
    const cat = (st.cats || [])[Number(ctx.match[1])];
    if (!cat) return ack(ctx, 'Invalid choice');
    await ack(ctx);
    st.data.category = cat;
    await ctx.editMessageText(`Service type: ${cat}`).catch(() => {});
    return advance(ctx, st);
  });
  bot.action('sell:edit', async (ctx) => {
    const st = getState(ctx);
    if (st.flow !== 'single') return ack(ctx, 'Session expired');
    await ack(ctx);
    return show(ctx, 'What would you like to change?', Markup.inlineKeyboard([...STEPS.filter((s) => s !== 'age').map((s) => [Markup.button.callback(LABEL[s], `sell:edit:${s}`)]), cancelRow()]));
  });
  bot.action(/^sell:edit:(\w+)$/, async (ctx) => {
    const st = getState(ctx);
    const step = ctx.match[1];
    if (st.flow !== 'single' || !STEPS.includes(step)) return ack(ctx, 'Session expired');
    await ack(ctx);
    st.step = step; st.editing = true;
    await setState(ctx, st);
    return ask(ctx, st);
  });
  bot.action('sell:confirm', async (ctx) => {
    const st = getState(ctx);
    if (st.flow !== 'single' || st.step !== 'preview') return ack(ctx, 'This submission was already handled');
    if (st.submitting) return ack(ctx, 'Already submitting...');
    st.submitting = true; await setState(ctx, st);
    await ack(ctx, 'Submitting...');
    try {
      const d = st.data;
      const l = await listings.create({ userId: ctx.state.user.id, source: 'bot', input: { project_name: d.project_name, category: d.category, description: d.description, details: d.details, creation_date: d.creation_date }, attachmentId: d.attachment_id });
      await clear(ctx);
      await ctx.editMessageText(`Submission received.\n\nListing ID: ${l.listing_code}\nStatus: Pending Review\n\nWe will notify you about every update.`).catch(() => {});
    } catch (e) {
      st.submitting = false; await setState(ctx, st);
      await fail(ctx, e);
    }
  });
};
module.exports.handleSingle = handleSingle;
module.exports.handleBulk = handleBulk;
module.exports.webLink = webLink;
