/**
 * Generates high-entropy random passphrases using Web Crypto CSPRNG.
 * Excludes visually ambiguous characters (0/O, 1/I/L).
 */
export const PASSPHRASE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const PASSPHRASE_LENGTH = 20;
export const PASSPHRASE_GROUP_SIZE = 4;

export function generatePassphrase(): string {
  const alphabetLen = PASSPHRASE_ALPHABET.length;
  const maxUnbiased = Math.floor(256 / alphabetLen) * alphabetLen;
  const chars: string[] = [];
  const buf = new Uint8Array(1);

  while (chars.length < PASSPHRASE_LENGTH) {
    crypto.getRandomValues(buf);
    const byte = buf[0]!;
    if (byte >= maxUnbiased) {
      continue;
    }
    chars.push(PASSPHRASE_ALPHABET[byte % alphabetLen]!);
  }

  const groups: string[] = [];
  for (let i = 0; i < chars.length; i += PASSPHRASE_GROUP_SIZE) {
    groups.push(chars.slice(i, i + PASSPHRASE_GROUP_SIZE).join(''));
  }
  return groups.join('-');
}

export function normalizePassphrase(input: string): string {
  return input.trim();
}

