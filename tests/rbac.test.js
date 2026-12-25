'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { requireAdmin, requireUser } = require('../backend/middleware/auth');

const run = (mw, req) => new Promise((resolve) => {
  const res = { status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); } };
  mw(req, res, () => resolve({ code: 200 }));
});

test('unauthenticated requests are refused', async () => {
  assert.strictEqual((await run(requireAdmin('read'), {})).code, 401);
  assert.strictEqual((await run(requireUser, {})).code, 401);
});
test('role permissions are enforced server-side', async () => {
  const roles = {
    support: ['read', 'support'], finance: ['read', 'finance', 'withdrawals'], moderator: ['read', 'listings'], readonly: ['read'], super: ['*'],
  };
  const as = (r) => ({ admin: { permissions: roles[r] } });
  assert.strictEqual((await run(requireAdmin('support'), as('support'))).code, 200);
  assert.strictEqual((await run(requireAdmin('withdrawals'), as('support'))).code, 403);
  assert.strictEqual((await run(requireAdmin('withdrawals'), as('finance'))).code, 200);
  assert.strictEqual((await run(requireAdmin('listings'), as('finance'))).code, 403);
  assert.strictEqual((await run(requireAdmin('*'), as('finance'))).code, 403); // system settings: super admin only
  assert.strictEqual((await run(requireAdmin('wallet'), as('readonly'))).code, 403);
  assert.strictEqual((await run(requireAdmin('*'), as('super'))).code, 200);
});
