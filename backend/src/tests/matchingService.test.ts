import { computeHyperlocalMatches, type TailorLocationData } from '../services/matchingService.js';

describe('computeHyperlocalMatches', () => {
  const validTailor: TailorLocationData = {
    id: 'tailor-1',
    name: 'Local Tailor',
    state: 'Uttar Pradesh',
    district: 'Lucknow',
    village: 'Mohanlalganj',
    availability: 'available',
    maxActiveOrders: 5,
    currentActiveOrders: 0,
    rating: 4,
    isVerified: true,
    servicesOffered: []
  };

  it('returns the local tailor match for case-insensitive locations', () => {
    const matches = computeHyperlocalMatches([validTailor], 'uttar pradesh', 'LUCKNOW', 'mohanlalganj');

    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ tier: 'same_village', estDistanceKm: 0.5 });
  });

  it('skips persisted profiles with missing location fields instead of throwing', () => {
    const malformedTailor = { ...validTailor, state: null } as unknown as TailorLocationData;

    expect(() => computeHyperlocalMatches([malformedTailor, validTailor], 'UP', 'Lucknow', 'Mohanlalganj'))
      .not.toThrow();
    expect(computeHyperlocalMatches([malformedTailor, validTailor], 'UP', 'Lucknow', 'Mohanlalganj'))
      .toHaveLength(1);
  });
});
