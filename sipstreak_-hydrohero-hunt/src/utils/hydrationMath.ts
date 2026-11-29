import type { PlantStatus } from '../types/hydration';

/**
 * UI-only helpers for Plant Companion stage display, campus distance sorting,
 * and browser notification schedule windows.
 * Official hydration & team score calculations run strictly on the backend.
 */

export function computePlantStatus(
  intakeMl: number,
  effectiveGoalMl: number,
  streakDays: number,
  simulateNeglect = false,
): PlantStatus {
  const progress = effectiveGoalMl > 0 ? intakeMl / effectiveGoalMl : 0;

  if (simulateNeglect || (progress < 0.25 && streakDays === 0)) {
    return {
      stage: progress < 0.15 ? 'seed' : 'sprout',
      stageLabel: simulateNeglect ? 'Wilting Sprout' : 'Thirsty Seed',
      stageIndex: progress < 0.15 ? 1 : 2,
      isWilted: true,
      healthPercent: Math.max(18, Math.round(progress * 100)),
      message:
        'Your companion is drooping from low hydration. Log a +250ml cup to restore leaf turgor.',
      nextMilestoneText: 'Reach 35% of today’s target to perk up leaves',
    };
  }

  if (progress >= 1 && streakDays >= 4) {
    return {
      stage: 'blooming',
      stageLabel: 'Fully Grown Botanical',
      stageIndex: 5,
      isWilted: false,
      healthPercent: 100,
      message:
        'Peak hydration unlocked! Consistent daily goals brought your HydroFern into full bloom.',
      nextMilestoneText: 'Maintain your streak to keep full canopy radiance',
    };
  }

  if (progress >= 0.8 || (progress >= 0.65 && streakDays >= 3)) {
    return {
      stage: 'healthy',
      stageLabel: 'Healthy Plant',
      stageIndex: 4,
      isWilted: false,
      healthPercent: Math.min(96, Math.round(70 + progress * 25)),
      message:
        'Deep emerald foliage and steady sap flow. One final glass completes today’s bloom.',
      nextMilestoneText: 'Hit 100% today with a 4+ day streak for Full Bloom',
    };
  }

  if (progress >= 0.45) {
    return {
      stage: 'growing',
      stageLabel: 'Growing Plant',
      stageIndex: 3,
      isWilted: false,
      healthPercent: Math.round(52 + progress * 30),
      message:
        'New shoots are unfurling cleanly. Keep sipping steadily through the afternoon.',
      nextMilestoneText: 'Reach 80% of daily target for Healthy Plant stage',
    };
  }

  if (progress >= 0.18) {
    return {
      stage: 'sprout',
      stageLabel: 'Small Sprout',
      stageIndex: 2,
      isWilted: false,
      healthPercent: Math.round(35 + progress * 40),
      message:
        'First cotyledon leaves emerged! Add another bottle to strengthen the stem.',
      nextMilestoneText: 'Reach 45% of daily target for Growing Plant stage',
    };
  }

  return {
    stage: 'seed',
    stageLabel: 'Germinating Seed',
    stageIndex: 1,
    isWilted: false,
    healthPercent: Math.max(25, Math.round(25 + progress * 50)),
    message:
      'Your seed is tucked into damp soil, waiting for your morning hydration log.',
    nextMilestoneText: 'Reach 18% of daily target to sprout',
  };
}

export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function isWithinReminderHours(
  currentHour: number,
  startHour: number,
  endHour: number,
): boolean {
  if (startHour <= endHour) {
    return currentHour >= startHour && currentHour <= endHour;
  }
  return currentHour >= startHour || currentHour <= endHour;
}
