import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
const config = { isProduction: true, cloudflareAccess: { teamDomain: 'example.cloudflareaccess.com', audience: 'expected-audience' } };
let verifiedPayload;
let verificationError;
let accessDecision = { allowed: true };
const verifiedTokens = [];
const accessChecks = [];
mock.module('../backend/src/config/index.js', { namedExports: { config } });
mock.module('jose', { namedExports: {
  createRemoteJWKSet: () => 'test-keyset',
  jwtVerify: async (token, keys, options) => {
    verifiedTokens.push({ token, keys, options });
    if (verificationError) throw verificationError;
    return { payload: verifiedPayload };
  },
} });
mock.module('../backend/src/services/dashboardAccessSecurity.js', { namedExports: {
  recordDashboardAccess: async (...args) => { accessChecks.push(args); return accessDecision; },
} });
const { requireCloudflareAccess } = await import('../backend/src/middleware/cloudflareAccess.js');
const { getCatalogAuditContext } = await import('../backend/src/services/catalogAuditContext.js');
const request = (headers = {}) => ({ ip: '203.0.113.10', get: (name) => headers[name], body: { email: 'spoofed@example.test' } });
const response = () => ({ statusCode: 200, headers: {}, status(code) { this.statusCode = code; return this; }, set(name, value) { this.headers[name] = value; return this; }, json(body) { this.body = body; return this; } });

test('only verified claims establish the audit actor; raw identity headers and tokens are not retained', async () => {
  verifiedPayload = { email: 'verified@example.test', sub: 'verified-subject', extraSecret: 'private' };
  const req = request({ 'cf-access-jwt-assertion': 'assertion-token', 'cf-access-authenticated-user-email': 'spoofed@example.test', cookie: 'CF_Authorization=other-token' });
  let stored;
  await requireCloudflareAccess(req, response(), async () => {
    await new Promise((resolve) => setImmediate(resolve));
    stored = getCatalogAuditContext();
  });
  assert.deepEqual(stored.actor, { source: 'cloudflare-access', email: 'verified@example.test', subject: 'verified-subject' });
  assert.match(stored.requestId, /^[a-f0-9-]{36}$/);
  assert.deepEqual(verifiedTokens.at(-1), { token: 'assertion-token', keys: 'test-keyset', options: { audience: 'expected-audience', issuer: 'https://example.cloudflareaccess.com' } });
  assert.equal(JSON.stringify(stored).includes('token'), false);
  assert.equal(JSON.stringify(stored).includes('private'), false);
  assert.deepEqual(getCatalogAuditContext(), {});
  assert.deepEqual(accessChecks.at(-1), [verifiedPayload, req.ip]);
});

test('missing or rejected credentials and identity-free payloads never reach the action', async () => {
  for (const mode of ['missing', 'invalid', 'missing identity']) {
    verifiedPayload = {};
    verificationError = mode === 'invalid' ? new Error('verification rejected') : undefined;
    const res = response();
    await requireCloudflareAccess(request(mode === 'missing' ? {} : { 'cf-access-jwt-assertion': 'token' }), res,
      () => assert.fail('An unidentified request must not proceed'));
    assert.equal(res.statusCode, 401, mode);
    assert.deepEqual(getCatalogAuditContext(), {});
  }
  verificationError = undefined;
});

test('cookie authentication uses the same verification and subject-only identities remain attributable', async () => {
  verifiedPayload = { sub: 'service-or-user-subject' };
  await requireCloudflareAccess(request({ cookie: 'other=ignored; CF_Authorization=encoded%2Dtoken' }), response(), () => {
    assert.deepEqual(getCatalogAuditContext().actor, { source: 'cloudflare-access', subject: 'service-or-user-subject' });
  });
  assert.equal(verifiedTokens.at(-1).token, 'encoded-token');
});

test('rapid verified-user IP changes enforce a 24-hour cooldown before dashboard actions', async () => {
  verifiedPayload = { email: 'verified@example.test', sub: 'verified-subject' };
  accessDecision = { allowed: false, cooldownUntil: new Date(Date.now() + 60_000) };
  const res = response();
  await requireCloudflareAccess(request({ 'cf-access-jwt-assertion': 'assertion-token' }), res,
    () => assert.fail('A cooled-down request must not reach the dashboard action'));
  assert.equal(res.statusCode, 429);
  assert.ok(Number(res.headers['Retry-After']) > 0);
  assert.match(res.body.error, /24-hour security cooldown/);
  accessDecision = { allowed: true };
});

test('local development is labelled explicitly rather than trusting a supplied identity', async () => {
  config.isProduction = false;
  try {
    await requireCloudflareAccess(request({ 'cf-access-jwt-assertion': 'not-verified' }), response(), () => {
      assert.deepEqual(getCatalogAuditContext().actor, { source: 'local-development' });
    });
  } finally { config.isProduction = true; }
});

const { CatalogAuditEvent } = await import('../backend/src/models/CatalogAuditEvent.js');
test('audit schema preserves account attribution without inventing identities for old records', async () => {
  const fields = { type: 'catalog-removed', targets: [], reason: 'Product deleted', startedAt: new Date(), status: 'pending' };
  const old = new CatalogAuditEvent(fields);
  await old.validate();
  assert.equal(old.toObject().actor, undefined);
  const current = new CatalogAuditEvent({ ...fields, actor: { source: 'cloudflare-access', email: 'admin@example.test', subject: 'subject', token: 'never-store' }, requestId: '6a89d684-bbec-4c29-8b4e-d974d43c348d' });
  await current.validate();
  assert.equal(current.toObject().actor.email, 'admin@example.test');
  assert.equal(current.toObject().actor.subject, 'subject');
  assert.equal(current.toObject().actor.token, undefined);
});
