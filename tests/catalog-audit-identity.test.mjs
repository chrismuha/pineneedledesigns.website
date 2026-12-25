import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
const config = { isProduction: true, cloudflareAccess: { teamDomain: 'example.cloudflareaccess.com', audience: 'expected-audience' } };
let verifiedPayload;
let verificationError;
const verifiedTokens = [];
mock.module('../backend/src/config/index.js', { namedExports: { config } });
mock.module('jose', { namedExports: {
  createRemoteJWKSet: () => 'test-keyset',
  jwtVerify: async (token, keys, options) => {
    verifiedTokens.push({ token, keys, options });
    if (verificationError) throw verificationError;
    return { payload: verifiedPayload };
  },
} });
const { requireCloudflareAccess } = await import('../backend/src/middleware/cloudflareAccess.js');
const { getCatalogAuditContext } = await import('../backend/src/services/catalogAuditContext.js');
const request = (headers = {}) => ({ get: (name) => headers[name], body: { email: 'spoofed@example.test' } });
const response = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });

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
