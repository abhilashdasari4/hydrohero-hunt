import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDistanceMeters,
  computePlantStatus,
  isWithinReminderHours,
} from './hydrationMath';

test('computePlantStatus transitions through 5 growth stages and handles wilting', () => {
  assert.equal(computePlantStatus(100, 2450, 1).stage, 'seed');
  assert.equal(computePlantStatus(600, 2450, 1).stage, 'sprout');
  assert.equal(computePlantStatus(1300, 2450, 2).stage, 'growing');
  assert.equal(computePlantStatus(2100, 2450, 2).stage, 'healthy');
  assert.equal(computePlantStatus(2450, 2450, 5).stage, 'blooming');

  const wilted = computePlantStatus(1200, 2450, 2, true);
  assert.equal(wilted.isWilted, true);
});

test('distance and daytime reminder windows work accurately', () => {
  const dist = calculateDistanceMeters(37.4275, -122.1697, 37.4285, -122.1697);
  assert.ok(dist > 90 && dist < 130);
  assert.equal(isWithinReminderHours(10, 8, 20), true);
  assert.equal(isWithinReminderHours(22, 8, 20), false);
});
