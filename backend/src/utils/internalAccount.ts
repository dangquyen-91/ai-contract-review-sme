import { randomInt } from 'crypto';

/*
 * Internal accounts are created and managed by an organization's Owner for staff who
 * have no real mailbox. Their login is `username@<account domain>.lawscan.local`, a
 * reserved suffix that never receives mail and cannot be registered or invited.
 */
export const INTERNAL_EMAIL_DOMAIN = 'lawscan.local';

export const isInternalEmail = (email: string) => {
  const domain = email.trim().toLowerCase().split('@')[1] ?? '';
  return domain === INTERNAL_EMAIL_DOMAIN || domain.endsWith(`.${INTERNAL_EMAIL_DOMAIN}`);
};

export const internalEmail = (username: string, accountDomain: string) =>
  `${username}@${accountDomain}.${INTERNAL_EMAIL_DOMAIN}`;

/** "Công ty Đức Minh" -> "cong-ty-duc-minh", trimmed to 30 characters. */
export function accountDomainFor(name: string) {
  const slug = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 30)
    .replace(/^-+|-+$/g, '');
  return slug || 'to-chuc';
}

const LOWER = 'abcdefghijkmnpqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';

/** 12 characters without look-alikes (0/O, 1/l/I), with each character class present. */
export function temporaryPassword(length = 12) {
  const pick = (set: string) => set[randomInt(set.length)];
  const all = LOWER + UPPER + DIGITS;
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS)];
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
