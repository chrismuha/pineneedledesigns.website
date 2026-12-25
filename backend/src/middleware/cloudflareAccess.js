import { createRemoteJWKSet, jwtVerify } from 'jose';

import { config } from '../config/index.js';
import { withLocalCatalogAuditIdentity, withVerifiedCatalogAuditIdentity } from '../services/catalogAuditContext.js';
import { recordDashboardAccess } from '../services/dashboardAccessSecurity.js';

const accessIssuer = `https://${config.cloudflareAccess.teamDomain}`;
const accessKeys = createRemoteJWKSet(new URL(`${accessIssuer}/cdn-cgi/access/certs`));

const cookieValue = (cookieHeader, name) => {
  const prefix = `${name}=`;
  const entry = String(cookieHeader || '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));

  return entry ? decodeURIComponent(entry.slice(prefix.length)) : '';
};

const accessToken = (req) => (
  String(req.get('cf-access-jwt-assertion') || '')
  || cookieValue(req.get('cookie'), 'CF_Authorization')
);

export const requireCloudflareAccess = async (req, res, next) => {
  // Local development does not run behind Cloudflare Access.
  if (!config.isProduction) return withLocalCatalogAuditIdentity(next);

  const token = accessToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Cloudflare Access authentication is required.' });
  }

  let payload;
  try {
    ({ payload } = await jwtVerify(token, accessKeys, {
      audience: config.cloudflareAccess.audience,
      issuer: accessIssuer,
    }));
  } catch {
    return res.status(401).json({ error: 'Cloudflare Access authentication is invalid or expired.' });
  }

  if (!((typeof payload.email === 'string' && payload.email.trim())
    || (typeof payload.sub === 'string' && payload.sub.trim()))) {
    return res.status(401).json({ error: 'Cloudflare Access identity is required.' });
  }

  let decision;
  try {
    decision = await recordDashboardAccess(payload, req.ip);
  } catch (error) {
    console.error('Dashboard IP security check failed:', error);
    return res.status(503).json({ error: 'Dashboard security checks are temporarily unavailable.' });
  }

  if (!decision.allowed) {
    const cooldownUntil = new Date(decision.cooldownUntil).getTime();
    const retryAfter = Math.max(1, Math.ceil((cooldownUntil - Date.now()) / 1000));
    res.set('Retry-After', String(retryAfter));
    return res.status(429).json({
      error: 'Dashboard access is paused after rapid IP changes. Try again when the 24-hour security cooldown expires.',
    });
  }

  req.cloudflareAccess = payload;
  try {
    return withVerifiedCatalogAuditIdentity(payload, next);
  } catch {
    return res.status(401).json({ error: 'Cloudflare Access identity is invalid.' });
  }
};
