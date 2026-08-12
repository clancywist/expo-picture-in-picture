import type { PipState } from './PictureInPicture.types';

export type PipFlags = Omit<PipState, 'unavailabilityReason'>;

export function derivePipState(flags: PipFlags): PipState {
  if (!flags.isSupported) {
    return { ...flags, unavailabilityReason: 'unsupported-device' };
  }
  if (!flags.isPossible) {
    return { ...flags, unavailabilityReason: 'not-currently-possible' };
  }
  return { ...flags };
}
