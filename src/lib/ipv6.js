// IPv6 address math with BigInt. Addresses are BigInt values 0n .. 2^128-1.
import { AddressError, parseIPv4, formatIPv4 } from './ipv4.js';

export const MAX_IPV6 = (1n << 128n) - 1n;

function checkPrefix(prefix) {
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 128) {
    throw new AddressError(`Prefix /${prefix} must be a whole number from 0 to 128`);
  }
}

function checkValue(value) {
  if (typeof value !== 'bigint' || value < 0n || value > MAX_IPV6) {
    throw new AddressError('Value is outside the IPv6 range');
  }
}

/** Parse any valid IPv6 text form (compressed, expanded, with embedded IPv4). */
export function parseIPv6(text) {
  if (typeof text !== 'string') throw new AddressError('Address must be text');
  let s = text.trim().toLowerCase();
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
  if (s === '') throw new AddressError('Enter an IPv6 address');
  if (s.includes('%')) throw new AddressError('Zone IDs (the %eth0 part) are not supported here');
  if (!/^[0-9a-f:.]+$/.test(s)) throw new AddressError(`"${text.trim()}" has characters IPv6 does not use`);

  const doubleColons = s.split('::').length - 1;
  if (doubleColons > 1) throw new AddressError('"::" can appear only once in an address');

  // A trailing dotted IPv4 part stands for the last two groups.
  const lastColon = s.lastIndexOf(':');
  if (s.slice(lastColon + 1).includes('.')) {
    if (lastColon === -1) throw new AddressError('That looks like an IPv4 address; use the IPv4 tab');
    const v4 = parseIPv4(s.slice(lastColon + 1));
    s = `${s.slice(0, lastColon + 1)}${(v4 >>> 16).toString(16)}:${(v4 & 0xffff).toString(16)}`;
  }

  let head;
  let rest;
  if (doubleColons === 1) {
    const [left, right] = s.split('::');
    head = left === '' ? [] : left.split(':');
    rest = right === '' ? [] : right.split(':');
  } else {
    head = s === '' ? [] : s.split(':');
    rest = [];
  }
  const groups = [...head, ...rest];
  const explicit = groups.length;
  if (doubleColons === 0 && explicit !== 8) {
    throw new AddressError(`An IPv6 address needs 8 groups, found ${explicit}`);
  }
  if (doubleColons === 1 && explicit > 7) {
    throw new AddressError('Too many groups for an address that uses "::"');
  }
  const fill = 8 - explicit;
  const full = [...head, ...Array(doubleColons ? fill : 0).fill('0'), ...rest];
  let value = 0n;
  for (const g of full) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) throw new AddressError(`"${g}" is not a valid group (1-4 hex digits)`);
    value = (value << 16n) | BigInt(parseInt(g, 16));
  }
  return value;
}

export function isValidIPv6(text) {
  try {
    parseIPv6(text);
    return true;
  } catch {
    return false;
  }
}

export function groups(value) {
  checkValue(value);
  const out = [];
  for (let i = 7; i >= 0; i--) out.push(Number((value >> BigInt(i * 16)) & 0xffffn));
  return out;
}

/** Full form with every group written as 4 digits. */
export function expandIPv6(value) {
  return groups(value)
    .map((g) => g.toString(16).padStart(4, '0'))
    .join(':');
}

/** Canonical short form (RFC 5952): lower case, no leading zeros, longest zero run as "::". */
export function compressIPv6(value) {
  const g = groups(value);
  let bestStart = -1;
  let bestLen = 0;
  for (let i = 0; i < 8; ) {
    if (g[i] !== 0) {
      i++;
      continue;
    }
    let j = i;
    while (j < 8 && g[j] === 0) j++;
    if (j - i > bestLen) {
      bestStart = i;
      bestLen = j - i;
    }
    i = j;
  }
  const hex = g.map((x) => x.toString(16));
  if (bestLen < 2) return hex.join(':');
  const left = hex.slice(0, bestStart).join(':');
  const right = hex.slice(bestStart + bestLen).join(':');
  return `${left}::${right}`;
}

export function prefixMask(prefix) {
  checkPrefix(prefix);
  if (prefix === 0) return 0n;
  return (MAX_IPV6 >> BigInt(128 - prefix)) << BigInt(128 - prefix);
}

export function parseIPv6CIDR(text) {
  if (typeof text !== 'string') throw new AddressError('Address must be text');
  const s = text.trim();
  const slash = s.lastIndexOf('/');
  if (slash === -1) return { address: parseIPv6(s), prefix: 128, assumed: true };
  const prefixText = s.slice(slash + 1).trim();
  if (!/^\d{1,3}$/.test(prefixText)) throw new AddressError(`"/${prefixText}" is not a prefix length`);
  const prefix = Number(prefixText);
  checkPrefix(prefix);
  return { address: parseIPv6(s.slice(0, slash)), prefix, assumed: false };
}

const SPECIAL = [
  ['::/128', 'Unspecified'],
  ['::1/128', 'Loopback'],
  ['::ffff:0:0/96', 'IPv4-mapped'],
  ['64:ff9b::/96', 'NAT64 well-known prefix'],
  ['100::/64', 'Discard-only'],
  ['2001::/32', 'Teredo tunnelling'],
  ['2001:db8::/32', 'Documentation'],
  ['2002::/16', '6to4'],
  ['fe80::/10', 'Link-local unicast'],
  ['fc00::/7', 'Unique local (ULA)'],
  ['ff00::/8', 'Multicast'],
  ['2000::/3', 'Global unicast'],
].map(([cidr, label]) => {
  const { address, prefix } = parseIPv6CIDR(cidr);
  return { network: address, prefix, label };
});

export function ipv6Type(value) {
  checkValue(value);
  for (const r of SPECIAL) {
    if ((value & prefixMask(r.prefix)) === r.network) return r.label;
  }
  return 'Reserved';
}

/** Multicast scope from the 4th hex digit (ff02:: is link-local scope). */
export function multicastScope(value) {
  if (ipv6Type(value) !== 'Multicast') return null;
  const scope = Number((value >> 112n) & 0xfn);
  const names = { 1: 'Interface-local', 2: 'Link-local', 4: 'Admin-local', 5: 'Site-local', 8: 'Organisation-local', 14: 'Global' };
  return names[scope] ?? `Scope ${scope}`;
}

export function toIPv6Binary(value) {
  return groups(value)
    .map((g) => g.toString(2).padStart(16, '0'))
    .join(':');
}

/** ip6.arpa reverse name. */
export function reversePointerV6(value) {
  return expandIPv6(value).replace(/:/g, '').split('').reverse().join('.') + '.ip6.arpa';
}

export function ipv6Info(address, prefix) {
  checkValue(address);
  checkPrefix(prefix);
  const mask = prefixMask(prefix);
  const network = address & mask;
  const last = network | (~mask & MAX_IPV6);
  const total = 1n << BigInt(128 - prefix);
  const info = {
    address,
    prefix,
    network,
    last,
    total,
    compressed: compressIPv6(address),
    expanded: expandIPv6(address),
    networkCompressed: compressIPv6(network),
    lastCompressed: compressIPv6(last),
    type: ipv6Type(address),
    scope: multicastScope(address),
    subnets64: prefix <= 64 ? 1n << BigInt(64 - prefix) : 0n,
    interfaceId: expandIPv6(address).split(':').slice(4).join(':'),
    reverse: reversePointerV6(address),
    binary: toIPv6Binary(address),
  };
  if (info.type === 'IPv4-mapped' || info.type === 'NAT64 well-known prefix') {
    info.embeddedIPv4 = formatIPv4(Number(address & 0xffffffffn));
  }
  return info;
}

export function splitIPv6(address, prefix, newPrefix, { limit = 64 } = {}) {
  checkPrefix(prefix);
  checkPrefix(newPrefix);
  if (newPrefix < prefix) throw new AddressError(`/${newPrefix} is larger than /${prefix}`);
  const base = address & prefixMask(prefix);
  const count = 1n << BigInt(newPrefix - prefix);
  const size = 1n << BigInt(128 - newPrefix);
  const shown = count < BigInt(limit) ? Number(count) : limit;
  const subnets = [];
  for (let i = 0; i < shown; i++) {
    const network = base + BigInt(i) * size;
    subnets.push({ index: i, network, prefix: newPrefix, text: `${compressIPv6(network)}/${newPrefix}` });
  }
  return { count, subnets, truncated: count > BigInt(shown) };
}

/** Parse a MAC address in the common notations into 6 bytes. */
export function parseMAC(text) {
  const hex = String(text).trim().toLowerCase().replace(/[^0-9a-f]/g, '');
  const looksValid = /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$|^([0-9a-f]{4}\.){2}[0-9a-f]{4}$|^[0-9a-f]{12}$/i.test(String(text).trim());
  if (!looksValid || hex.length !== 12) {
    throw new AddressError(`"${String(text).trim()}" is not a MAC address (try aa:bb:cc:dd:ee:ff)`);
  }
  return hex.match(/../g).map((b) => parseInt(b, 16));
}

/**
 * Modified EUI-64 interface ID used by SLAAC: split the MAC, insert ff:fe and
 * flip the universal/local bit (0x02) of the first byte.
 */
export function eui64(mac, prefixText = 'fe80::/64') {
  const bytes = parseMAC(mac);
  const id = [bytes[0] ^ 0x02, bytes[1], bytes[2], 0xff, 0xfe, bytes[3], bytes[4], bytes[5]];
  let interfaceId = 0n;
  for (const b of id) interfaceId = (interfaceId << 8n) | BigInt(b);
  const { address, prefix } = parseIPv6CIDR(prefixText);
  if (prefix !== 64) throw new AddressError('SLAAC uses a /64 prefix');
  const full = (address & prefixMask(64)) | interfaceId;
  return {
    interfaceId: expandIPv6(interfaceId).split(':').slice(4).join(':'),
    address: full,
    compressed: compressIPv6(full),
    flippedByte: { before: bytes[0], after: id[0] },
  };
}
