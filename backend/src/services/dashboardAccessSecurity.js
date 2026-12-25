import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { config } from '../config/index.js';
import { DashboardAccessState } from '../models/DashboardAccessState.js';

export const DASHBOARD_IP_CHANGE_WINDOW_MS = 30 * 60 * 1000;
export const DASHBOARD_IP_CHANGE_LIMIT = 5;
export const DASHBOARD_IP_COOLDOWN_MS = 24 * 60 * 60 * 1000;

let indexCreation;
const ensureIndexes = () => {
  if (!indexCreation) {
    indexCreation = Promise.all([
      DashboardAccessState.collection.createIndex({ identityKey: 1 }, { unique: true, name: 'identityKey_1' }),
      DashboardAccessState.collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'expiresAt_ttl' }),
    ]);
  }
  return indexCreation;
};

const keyedHash = (value) => createHmac('sha256', config.sessionSecret).update(value).digest('hex');

const identityValue = (payload) => {
  if (typeof payload?.sub === 'string' && payload.sub.trim()) return `subject:${payload.sub.trim()}`;
  if (typeof payload?.email === 'string' && payload.email.trim()) return `email:${payload.email.trim().toLowerCase()}`;
  throw new Error('Verified Cloudflare Access identity is missing.');
};

export const transitionDashboardAccessState = (state, ipHash, now) => {
  const currentTime = new Date(now);
  const currentTimestamp = currentTime.getTime();
  if (!Number.isFinite(currentTimestamp)) throw new Error('Dashboard access timestamp is invalid.');

  const existingCooldown = state.cooldownUntil ? new Date(state.cooldownUntil) : null;
  if (existingCooldown && existingCooldown.getTime() > currentTimestamp) {
    return {
      allowed: false,
      changed: false,
      cooldownUntil: existingCooldown,
      recentIps: state.recentIps || [],
      expiresAt: state.expiresAt,
    };
  }

  const cutoff = currentTimestamp - DASHBOARD_IP_CHANGE_WINDOW_MS;
  const recentIps = (state.recentIps || []).filter((entry) => new Date(entry.seenAt).getTime() > cutoff);
  const currentEntry = recentIps.find((entry) => entry.ipHash === ipHash);
  if (currentEntry) currentEntry.seenAt = currentTime;
  else recentIps.push({ ipHash, seenAt: currentTime });

  const triggered = recentIps.length >= DASHBOARD_IP_CHANGE_LIMIT;
  const cooldownUntil = triggered ? new Date(currentTimestamp + DASHBOARD_IP_COOLDOWN_MS) : null;
  return {
    allowed: !triggered,
    changed: true,
    cooldownUntil,
    recentIps,
    expiresAt: cooldownUntil || new Date(currentTimestamp + DASHBOARD_IP_CHANGE_WINDOW_MS),
  };
};

const readState = async (identityKey) => DashboardAccessState.findOne({ identityKey }).lean();

const createState = async (identityKey, now) => {
  try {
    return await DashboardAccessState.findOneAndUpdate({ identityKey }, {
      $setOnInsert: {
        identityKey,
        recentIps: [],
        cooldownUntil: null,
        expiresAt: new Date(now.getTime() + DASHBOARD_IP_CHANGE_WINDOW_MS),
        revision: 0,
      },
    }, { upsert: true, new: true, lean: true });
  } catch (error) {
    if (error?.code !== 11000) throw error;
    return readState(identityKey);
  }
};

export const recordDashboardAccess = async (payload, clientIp, now = new Date()) => {
  const currentTime = new Date(now);
  if (!Number.isFinite(currentTime.getTime())) throw new Error('Dashboard access timestamp is invalid.');
  if (!isIP(clientIp)) throw new Error('A valid client IP is required for dashboard access checks.');
  if (!config.sessionSecret) throw new Error('Dashboard access hashing secret is unavailable.');

  await ensureIndexes();
  const identityKey = keyedHash(identityValue(payload));
  const ipHash = keyedHash(`ip:${clientIp.trim().toLowerCase()}`);
  let state = await readState(identityKey) || await createState(identityKey, currentTime);

  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (!state) throw new Error('Dashboard access state could not be initialized.');
    const next = transitionDashboardAccessState(state, ipHash, currentTime);
    if (!next.changed) return { allowed: false, cooldownUntil: next.cooldownUntil };

    const result = await DashboardAccessState.updateOne({
      _id: state._id,
      revision: state.revision ?? 0,
    }, {
      $set: {
        recentIps: next.recentIps,
        cooldownUntil: next.cooldownUntil,
        expiresAt: next.expiresAt,
      },
      $inc: { revision: 1 },
    });
    if (result.modifiedCount === 1) {
      return { allowed: next.allowed, cooldownUntil: next.cooldownUntil };
    }
    state = await readState(identityKey) || await createState(identityKey, currentTime);
  }

  throw new Error('Dashboard access state changed too frequently to verify safely.');
};
