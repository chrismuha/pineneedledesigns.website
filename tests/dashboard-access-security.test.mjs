import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const states = new Map();
const clone = (value) => value ? structuredClone(value) : null;
const config = { sessionSecret: 'test-session-secret' };
mock.module('../backend/src/config/index.js', { namedExports: { config } });
mock.module('../backend/src/models/DashboardAccessState.js', { namedExports: {
  DashboardAccessState: {
    collection: { createIndex: async () => 'index-created' },
    findOne: ({ identityKey }) => ({ lean: async () => clone(states.get(identityKey)) }),
    findOneAndUpdate: async ({ identityKey }, update) => {
      if (!states.has(identityKey)) {
        states.set(identityKey, { _id: identityKey, ...clone(update.$setOnInsert) });
      }
      return clone(states.get(identityKey));
    },
    updateOne: async ({ _id, revision }, update) => {
      const state = states.get(_id);
      if (!state || state.revision !== revision) return { modifiedCount: 0 };
      Object.assign(state, clone(update.$set));
      state.revision += update.$inc.revision;
      return { modifiedCount: 1 };
    },
  },
} });
const { recordDashboardAccess } = await import('../backend/src/services/dashboardAccessSecurity.js');

 test('five distinct IPs in 30 minutes trigger a persistent 24-hour cooldown without storing raw IPs', async () => {
  const identity = { sub: 'verified-admin-subject' };
  const now = new Date('2026-12-25T12:00:00.000Z');
  let decision;
  for (let index = 1; index <= 5; index += 1) {
    decision = await recordDashboardAccess(identity, `203.0.113.${index}`, now);
  }

  assert.equal(decision.allowed, false);
  assert.equal(decision.cooldownUntil.toISOString(), '2026-12-26T12:00:00.000Z');
  const savedState = [...states.values()][0];
  assert.equal(savedState.recentIps.length, 5);
  assert.equal(JSON.stringify(savedState).includes('203.0.113.'), false);

  const stillBlocked = await recordDashboardAccess(identity, '203.0.113.20', new Date('2026-12-25T14:00:00.000Z'));
  assert.equal(stillBlocked.allowed, false);
  assert.equal(stillBlocked.cooldownUntil.toISOString(), '2026-12-26T12:00:00.000Z');

  const afterCooldown = await recordDashboardAccess(identity, '203.0.113.20', new Date('2026-12-26T12:00:00.001Z'));
  assert.equal(afterCooldown.allowed, true);
});

test('repeated requests from one IP do not trigger the address-change cooldown', async () => {
  const identity = { sub: 'stable-admin-subject' };
  const now = new Date('2026-12-25T12:00:00.000Z');
  for (let index = 0; index < 8; index += 1) {
    const decision = await recordDashboardAccess(identity, '203.0.113.50', now);
    assert.equal(decision.allowed, true);
  }
  const savedState = [...states.values()].find((state) => state.recentIps.length === 1);
  assert.ok(savedState);
  assert.equal(savedState.recentIps.length, 1);
});
