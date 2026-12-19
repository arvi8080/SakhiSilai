export interface TailorLocationData {
  id: string;
  name: string;
  state: string;
  district: string;
  village: string;
  availability: 'available' | 'limited' | 'unavailable';
  maxActiveOrders: number;
  currentActiveOrders: number;
  rating: number;
  isVerified: boolean;
  servicesOffered: string[];
}

function normalizedLocation(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function computeHyperlocalMatches(
  tailors: TailorLocationData[],
  userState: string,
  userDistrict: string,
  userVillage: string
) {
  const normalizedState = normalizedLocation(userState);
  const normalizedDistrict = normalizedLocation(userDistrict);
  const normalizedVillage = normalizedLocation(userVillage);

  return tailors
    .filter(t => t &&
      t.isVerified &&
      Number(t.currentActiveOrders) < Number(t.maxActiveOrders) &&
      t.availability !== 'unavailable' &&
      normalizedLocation(t.state) !== '' &&
      normalizedLocation(t.district) !== '' &&
      normalizedLocation(t.village) !== '')
    .map(t => {
      const tailorState = normalizedLocation(t.state);
      const tailorDistrict = normalizedLocation(t.district);
      const tailorVillage = normalizedLocation(t.village);
      const isSameVillage = tailorState === normalizedState &&
        tailorDistrict === normalizedDistrict &&
        tailorVillage === normalizedVillage;

      const isSameDistrict = tailorState === normalizedState &&
        tailorDistrict === normalizedDistrict;

      let score = 50;
      let tier = 'other';
      let estDistanceKm = 8.5;

      if (isSameVillage) {
        tier = 'same_village';
        score = 100;
        estDistanceKm = 0.5;
      } else if (isSameDistrict) {
        tier = 'nearby_area';
        score = 80;
        estDistanceKm = 3.2;
      }

      if (t.availability === 'available') score += 10;
      score += (Number(t.rating) || 0) * 2;

      return {
        tailor: t,
        tier,
        score,
        estDistanceKm
      };
    })
    .sort((a, b) => b.score - a.score);
}
