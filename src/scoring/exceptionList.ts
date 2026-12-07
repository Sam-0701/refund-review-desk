export const DEFAULT_EXCEPTION_ADDRESSES: string[] = [
  'Nilgiri Hostel, IIT Campus, Hauz Khas, New Delhi',
  'Prestige Tech Park Tower B, Outer Ring Road, Bengaluru',
  'Greenfield Cooperative Housing Society, Powai, Mumbai',
];

/**
 * Normalizes an address string for matching across minor formatting variants.
 */
export function normalizeAddress(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[#.,/\\-]+/g, ' ')
    .replace(/\b(flat|apt|apartment|unit|room|no|number|floor)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isAddressOnExceptionList(
  rawAddress: string,
  exceptionList: ReadonlyArray<string>
): boolean {
  const normAddr = normalizeAddress(rawAddress);
  if (!normAddr) return false;

  for (const entry of exceptionList) {
    const normEntry = normalizeAddress(entry);
    if (!normEntry) continue;
    if (normAddr === normEntry || normAddr.includes(normEntry) || normEntry.includes(normAddr)) {
      return true;
    }
  }
  return false;
}

