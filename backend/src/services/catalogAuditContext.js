import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

const context = new AsyncLocalStorage();
const identityField = (value, maximum) => (
  typeof value === 'string' && value.trim() && value.length <= maximum
    && !/[\u0000-\u001f\u007f]/u.test(value) ? value.trim() : undefined
);

// Call only after Cloudflare's token has been verified. Never copy headers,
// cookies, token contents, or request bodies into the audit context.
export const withVerifiedCatalogAuditIdentity = (payload, next) => {
  const email = identityField(payload.email, 320);
  const subject = identityField(payload.sub, 255);
  if (!email && !subject) throw new Error('Verified access identity is missing');
  const actor = Object.freeze({ source: 'cloudflare-access',
    ...(email ? { email } : {}), ...(subject ? { subject } : {}) });
  return context.run(Object.freeze({ actor, requestId: randomUUID() }), next);
};

export const withLocalCatalogAuditIdentity = (next) => context.run(Object.freeze({
  actor: Object.freeze({ source: 'local-development' }), requestId: randomUUID(),
}), next);

// No context means a legacy/internal caller, not an identified dashboard user.
export const getCatalogAuditContext = () => context.getStore() || {};
