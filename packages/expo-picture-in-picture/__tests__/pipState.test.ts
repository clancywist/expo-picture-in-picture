import { derivePipState } from '../src/pipState';

describe('derivePipState', () => {
  it('nomme le device quand le PiP n’y est pas supporté', () => {
    expect(derivePipState({ isSupported: false, isPossible: false, isActive: false })).toEqual({
      isSupported: false,
      isPossible: false,
      isActive: false,
      unavailabilityReason: 'unsupported-device',
    });
  });

  it('distingue un device capable d’une projection momentanément impossible', () => {
    expect(derivePipState({ isSupported: true, isPossible: false, isActive: false })).toEqual({
      isSupported: true,
      isPossible: false,
      isActive: false,
      unavailabilityReason: 'not-currently-possible',
    });
  });

  it('n’attache aucune raison quand la projection est possible', () => {
    expect(derivePipState({ isSupported: true, isPossible: true, isActive: false })).toEqual({
      isSupported: true,
      isPossible: true,
      isActive: false,
    });
  });

  it('laisse « supporté » l’emporter sur « possible » : un device incapable n’est pas une condition passagère', () => {
    expect(
      derivePipState({ isSupported: false, isPossible: true, isActive: false })
        .unavailabilityReason
    ).toBe('unsupported-device');
  });
});
