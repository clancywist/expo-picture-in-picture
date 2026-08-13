import { derivePipState } from '../src/pipState';

describe('derivePipState', () => {
  it('names the device when PiP is not supported on it', () => {
    expect(derivePipState({ isSupported: false, isPossible: false, isActive: false })).toEqual({
      isSupported: false,
      isPossible: false,
      isActive: false,
      unavailabilityReason: 'unsupported-device',
    });
  });

  it('tells a capable device apart from a momentarily impossible projection', () => {
    expect(derivePipState({ isSupported: true, isPossible: false, isActive: false })).toEqual({
      isSupported: true,
      isPossible: false,
      isActive: false,
      unavailabilityReason: 'not-currently-possible',
    });
  });

  it('attaches no reason when the projection is possible', () => {
    expect(derivePipState({ isSupported: true, isPossible: true, isActive: false })).toEqual({
      isSupported: true,
      isPossible: true,
      isActive: false,
    });
  });

  it('lets "supported" win over "possible": an incapable device is not a passing condition', () => {
    expect(
      derivePipState({ isSupported: false, isPossible: true, isActive: false })
        .unavailabilityReason
    ).toBe('unsupported-device');
  });
});
