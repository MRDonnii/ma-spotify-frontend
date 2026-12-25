// Shared helpers for keeping a Safety Limiter at the end of an active DSP chain and placing
// level-matching Gain filters right ahead of it, matching Music Assistant's own filter order.
import {
  DSPFilterType,
  type DSPFilter,
  type GainFilter,
  type SafetyLimiterFilter,
} from "@/plugins/api/interfaces";

export const DEFAULT_LIMITER_CEILING = -2;

export const defaultSafetyLimiter = (): SafetyLimiterFilter => ({
  type: DSPFilterType.SAFETY_LIMITER,
  enabled: true,
  ceiling: DEFAULT_LIMITER_CEILING,
});

export const isDefaultSafetyLimiter = (
  f?: DSPFilter,
): f is SafetyLimiterFilter =>
  !!f &&
  f.type === DSPFilterType.SAFETY_LIMITER &&
  f.enabled &&
  f.ceiling === DEFAULT_LIMITER_CEILING;

export const hasActiveLimiter = (filters: DSPFilter[]): boolean =>
  filters.some((f) => f.type === DSPFilterType.SAFETY_LIMITER && f.enabled);

/** Appends a default Safety Limiter if the chain has no enabled Safety Limiter. */
export function ensureSafetyLimiter(filters: DSPFilter[]): {
  filters: DSPFilter[];
  added: boolean;
} {
  if (hasActiveLimiter(filters)) return { filters, added: false };
  return { filters: [...filters, defaultSafetyLimiter()], added: true };
}

/** Inserts a filter at the end of the chain, right ahead of a trailing Safety Limiter. */
export function insertBeforeLimiter(
  filters: DSPFilter[],
  filter: DSPFilter,
): DSPFilter[] {
  const last = filters[filters.length - 1];
  if (last?.type === DSPFilterType.SAFETY_LIMITER) {
    return [...filters.slice(0, -1), filter, last];
  }
  return [...filters, filter];
}

/** Inserts multiple filters right ahead of a trailing Safety Limiter. */
export function appendBeforeLimiter(
  filters: DSPFilter[],
  extra: DSPFilter[],
): DSPFilter[] {
  if (!extra.length) return filters;
  const last = filters[filters.length - 1];
  if (last?.type === DSPFilterType.SAFETY_LIMITER) {
    return [...filters.slice(0, -1), ...extra, last];
  }
  return [...filters, ...extra];
}

/** Index of an enabled Gain filter sitting at the tail of the chain (right before any trailing
 *  Safety Limiter), or -1 when there is none. */
export function trailingGainIndex(filters: DSPFilter[]): number {
  if (!filters.length) return -1;
  const idx =
    filters[filters.length - 1].type === DSPFilterType.SAFETY_LIMITER
      ? filters.length - 2
      : filters.length - 1;
  if (idx < 0) return -1;
  const candidate = filters[idx];
  return candidate.type === DSPFilterType.GAIN && candidate.enabled ? idx : -1;
}

export function trailingGainFilter(filters: DSPFilter[]): GainFilter | null {
  const idx = trailingGainIndex(filters);
  return idx >= 0 ? (filters[idx] as GainFilter) : null;
}
