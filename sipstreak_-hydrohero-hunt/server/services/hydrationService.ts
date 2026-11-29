export const CAFFEINE_OFFSET_PER_DRINK_ML = 200;
export const MIN_WEIGHT_KG = 30;
export const MAX_WEIGHT_KG = 250;
export const MIN_WATER_LOG_ML = 10;
export const MAX_WATER_LOG_ML = 5000;

export const ALLOWED_DRINK_TYPES = [
  'water',
  'cup',
  'bottle',
  'tumbler',
  'custom',
  'qr',
  'coffee',
  'energy-drink',
] as const;

export type DrinkType = (typeof ALLOWED_DRINK_TYPES)[number];

export function isCaffeineDrinkType(drinkType: string): boolean {
  return drinkType === 'coffee' || drinkType === 'energy-drink';
}

/**
 * DailyGoal = WeightKg * 35
 * Calculates the baseline daily water target in milliliters from body weight in kg.
 */
export function calculateDailyGoal(weightKg: number): number {
  if (!Number.isFinite(weightKg) || weightKg < MIN_WEIGHT_KG || weightKg > MAX_WEIGHT_KG) {
    throw new Error(`Weight must be between ${MIN_WEIGHT_KG} and ${MAX_WEIGHT_KG} kg.`);
  }
  return Math.round(weightKg * 35);
}

/**
 * Adds +200ml compensatory requirement for every logged caffeinated drink.
 */
export function calculateCaffeineOffset(caffeineCount: number): number {
  const safeCount = Math.max(0, Math.floor(Number.isFinite(caffeineCount) ? caffeineCount : 0));
  return safeCount * CAFFEINE_OFFSET_PER_DRINK_ML;
}

/**
 * EffectiveGoal = BaseDailyGoal + (CaffeineCount * 200)
 */
export function calculateEffectiveDailyGoal(baseGoalMl: number, caffeineCount: number): number {
  const safeBase = Number.isFinite(baseGoalMl) && baseGoalMl > 0 ? Math.round(baseGoalMl) : 2450;
  return safeBase + calculateCaffeineOffset(caffeineCount);
}

/**
 * HydrationPercentage = (Intake / DailyGoal) * 100
 */
export function calculateHydrationPercentage(intakeMl: number, dailyGoalMl: number): number {
  if (!Number.isFinite(dailyGoalMl) || dailyGoalMl <= 0) {
    return 0;
  }
  const safeIntake = Number.isFinite(intakeMl) && intakeMl > 0 ? intakeMl : 0;
  return Number(((safeIntake / dailyGoalMl) * 100).toFixed(1));
}

/**
 * RemainingWater = MAX(0, DailyGoal - Intake)
 */
export function calculateRemainingWater(dailyGoalMl: number, intakeMl: number): number {
  const safeGoal = Number.isFinite(dailyGoalMl) && dailyGoalMl > 0 ? dailyGoalMl : 0;
  const safeIntake = Number.isFinite(intakeMl) && intakeMl > 0 ? intakeMl : 0;
  return Math.max(0, Math.round(safeGoal - safeIntake));
}

export function validateHydrationLogInput(amountMl: unknown, drinkType: unknown): {
  valid: boolean;
  amountMl: number;
  drinkType: DrinkType;
  error?: string;
} {
  const typeStr = typeof drinkType === 'string' && drinkType.trim() ? drinkType.trim() : 'water';
  if (!ALLOWED_DRINK_TYPES.includes(typeStr as DrinkType)) {
    return {
      valid: false,
      amountMl: 0,
      drinkType: 'water',
      error: `Invalid drink type "${typeStr}".`,
    };
  }

  if (isCaffeineDrinkType(typeStr)) {
    return {
      valid: true,
      amountMl: CAFFEINE_OFFSET_PER_DRINK_ML,
      drinkType: typeStr as DrinkType,
    };
  }

  const parsedAmount = Number(amountMl);
  if (!Number.isFinite(parsedAmount) || parsedAmount < MIN_WATER_LOG_ML || parsedAmount > MAX_WATER_LOG_ML) {
    return {
      valid: false,
      amountMl: 0,
      drinkType: 'water',
      error: `Water intake must be between ${MIN_WATER_LOG_ML} ml and ${MAX_WATER_LOG_ML} ml.`,
    };
  }

  return {
    valid: true,
    amountMl: Math.round(parsedAmount),
    drinkType: typeStr as DrinkType,
  };
}
