// Number base conversion helpers for the binary/hex view.
import { AddressError } from './ipv4.js';

const PATTERNS = {
  2: /^[01]+$/,
  10: /^\d+$/,
  16: /^[0-9a-f]+$/i,
};

/** Read a number written in base 2, 10 or 16. Accepts 0b / 0x prefixes and spaces/dots/underscores. */
export function parseNumber(text, base = 10) {
  let s = String(text).trim().replace(/[\s_.]/g, '');
  if (base === 2 && /^0b/i.test(s)) s = s.slice(2);
  if (base === 16 && /^0x/i.test(s)) s = s.slice(2);
  if (!PATTERNS[base]) throw new AddressError(`Base ${base} is not supported`);
  if (s === '' || !PATTERNS[base].test(s)) {
    const names = { 2: 'binary (0 and 1)', 10: 'decimal (0-9)', 16: 'hex (0-9, A-F)' };
    throw new AddressError(`"${String(text).trim()}" is not ${names[base]}`);
  }
  const value = BigInt(base === 10 ? s : `0${base === 2 ? 'b' : 'x'}${s}`);
  return value;
}

/** Show one value in all three bases, grouped for reading. */
export function convertAll(value) {
  const v = BigInt(value);
  if (v < 0n) throw new AddressError('Only non-negative numbers are supported');
  const bin = v.toString(2);
  const padded = bin.padStart(Math.ceil(bin.length / 8) * 8, '0');
  return {
    decimal: v.toString(10),
    binary: padded.match(/.{1,8}/g).join(' '),
    hex: '0x' + v.toString(16).toUpperCase(),
    bits: bin.length,
  };
}

export const PLACE_VALUES = [128, 64, 32, 16, 8, 4, 2, 1];

/** Break one octet into place values, as students do on paper. */
export function octetBreakdown(octet) {
  if (!Number.isInteger(octet) || octet < 0 || octet > 255) {
    throw new AddressError('An octet is a whole number from 0 to 255');
  }
  const bits = PLACE_VALUES.map((place) => ((octet & place) !== 0 ? 1 : 0));
  const sum = PLACE_VALUES.filter((_, i) => bits[i]).join(' + ') || '0';
  return { octet, bits, sum: `${sum} = ${octet}` };
}

/** Mask octet values in order: 0, 128, 192, ... 255. */
export const MASK_OCTETS = [0, 128, 192, 224, 240, 248, 252, 254, 255];
