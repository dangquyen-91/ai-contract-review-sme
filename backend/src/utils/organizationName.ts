import { escapeRegExp } from './regex';

const words = (name: string) => name.normalize('NFC').trim().split(/\s+/).filter(Boolean);

/** An organization name ignoring case and spacing, so `Công ty  ABC` and `CÔNG TY ABC` are the same name. */
export const organizationNameKey = (name: string) => words(name).join(' ').toLocaleLowerCase('vi');

/** Matches a stored name equal to `name` ignoring case and spacing, for organizations saved without a key. */
export const organizationNamePattern = (name: string) =>
  new RegExp(`^\\s*${words(name).map(escapeRegExp).join('\\s+')}\\s*$`, 'i');
