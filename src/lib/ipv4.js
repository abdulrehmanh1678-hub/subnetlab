// IPv4 address math. Addresses are plain unsigned 32-bit numbers (0 .. 2^32-1).
// Bitwise operators in JS work on signed 32-bit ints, so every result that
// goes through one is normalised with `>>> 0`.

export class AddressError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AddressError';
  }
}

export const MAX_IPV4 = 0xffffffff;

/** Parse dotted-quad text ("192.168.1.10") into an unsigned 32-bit number. */
export function parseIPv4(text) {
  if (typeof text !== 'string') throw new AddressError('Address must be text');
  const s = text.trim();
  if (s === '') throw new AddressError('Enter an IPv4 address');
  const parts = s.split('.');
  if (parts.length !== 4) {
    throw new AddressError(`"${s}" needs exactly 4 octets separated by dots`);
  }
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      throw new AddressError(`"${part}" is not a valid octet (use 0-255)`);
    }
    if (part.length > 1 && part[0] === '0') {
      // Some tools read 010 as octal (8). Refuse instead of guessing.
      throw new AddressError(`Octet "${part}" has a leading zero, which is ambiguous`);
    }
    const n = Number(part);
    if (n > 255) throw new AddressError(`Octet ${n} is above 255`);
    value = value * 256 + n;
  }
  return value;
}

export function isValidIPv4(text) {
  try {
    parseIPv4(text);
    return true;
  } catch {
    return false;
  }
}

/** Format an unsigned 32-bit number as dotted-quad text. */
export function formatIPv4(n) {
  checkInt(n);
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

export function octets(n) {
  checkInt(n);
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
}

function checkInt(n) {
  if (!Number.isInteger(n) || n < 0 || n > MAX_IPV4) {
    throw new AddressError(`${n} is outside the IPv4 range`);
  }
}

function checkPrefix(prefix) {
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    throw new AddressError(`Prefix /${prefix} must be a whole number from 0 to 32`);
  }
}

export function prefixToMask(prefix) {
  checkPrefix(prefix);
  if (prefix === 0) return 0;
  return (0xffffffff << (32 - prefix)) >>> 0;
}

/** Convert a mask (number) to its prefix length. Throws for non-contiguous masks. */
export function maskToPrefix(mask) {
  checkInt(mask);
  const inverted = ~mask >>> 0;
  // A valid mask's inverse is 0...01...1, so inverse+1 is a power of two.
  if ((inverted & (inverted + 1)) !== 0) {
    throw new AddressError(`${formatIPv4(mask)} is not a valid mask (its 1 bits must be contiguous)`);
  }
  return 32 - popcount(inverted);
}

export function popcount(n) {
  let count = 0;
  let v = n >>> 0;
  while (v) {
    v &= v - 1;
    count++;
  }
  return count;
}

export function wildcardForPrefix(prefix) {
  return ~prefixToMask(prefix) >>> 0;
}

/** Number of addresses in a block of the given prefix. */
export function blockSize(prefix) {
  checkPrefix(prefix);
  return 2 ** (32 - prefix);
}

/**
 * Usable hosts the textbook way (2^h - 2) or with RFC 3021 rules, where a /31
 * carries 2 hosts on a point-to-point link and a /32 is a single host route.
 */
export function usableHosts(prefix, { rfc3021 = true } = {}) {
  checkPrefix(prefix);
  if (rfc3021) {
    if (prefix === 32) return 1;
    if (prefix === 31) return 2;
  } else if (prefix >= 31) {
    return 0;
  }
  return 2 ** (32 - prefix) - 2;
}

/** Smallest prefix whose block holds `hosts` usable addresses (2^h - 2 rule). */
export function prefixForHosts(hosts) {
  if (!Number.isInteger(hosts) || hosts < 1) {
    throw new AddressError('Number of hosts must be a whole number of at least 1');
  }
  for (let prefix = 30; prefix >= 0; prefix--) {
    if (2 ** (32 - prefix) - 2 >= hosts) return prefix;
  }
  throw new AddressError(`${hosts} hosts do not fit in any IPv4 network`);
}

/** Bits to borrow (and resulting prefix) to make at least `count` subnets. */
export function prefixForSubnets(basePrefix, count) {
  checkPrefix(basePrefix);
  if (!Number.isInteger(count) || count < 1) {
    throw new AddressError('Number of subnets must be a whole number of at least 1');
  }
  const bits = Math.ceil(Math.log2(count));
  const prefix = basePrefix + bits;
  if (prefix > 32) {
    throw new AddressError(`/${basePrefix} cannot be split into ${count} subnets`);
  }
  return { bits, prefix, subnets: 2 ** bits };
}

/** Parse "a.b.c.d/nn", "a.b.c.d/255.255.255.0", "a.b.c.d 255.255.255.0" or a bare address. */
export function parseCIDR(text) {
  if (typeof text !== 'string') throw new AddressError('Address must be text');
  const s = text.trim().replace(/\s+/g, ' ');
  if (s === '') throw new AddressError('Enter an address such as 192.168.1.10/24');
  let addrText = s;
  let maskText = null;
  if (s.includes('/')) {
    const pieces = s.split('/');
    if (pieces.length !== 2) throw new AddressError(`"${s}" has more than one "/"`);
    [addrText, maskText] = pieces.map((p) => p.trim());
  } else if (s.includes(' ')) {
    const pieces = s.split(' ');
    if (pieces.length !== 2) throw new AddressError(`Could not read "${s}"`);
    [addrText, maskText] = pieces;
  }
  const address = parseIPv4(addrText);
  if (maskText === null) {
    const prefix = classfulPrefix(address);
    return { address, prefix, assumed: true };
  }
  let prefix;
  if (/^\d{1,2}$/.test(maskText)) {
    prefix = Number(maskText);
    checkPrefix(prefix);
  } else if (maskText.includes('.')) {
    prefix = maskToPrefix(parseIPv4(maskText));
  } else {
    throw new AddressError(`"${maskText}" is not a prefix length or a dotted mask`);
  }
  return { address, prefix, assumed: false };
}

export function formatCIDR(address, prefix) {
  return `${formatIPv4(address)}/${prefix}`;
}

export function addressClass(address) {
  const first = address >>> 24;
  if (first < 128) return 'A';
  if (first < 192) return 'B';
  if (first < 224) return 'C';
  if (first < 240) return 'D';
  return 'E';
}

/** Default prefix the old classful system gave an address (used when none is typed). */
export function classfulPrefix(address) {
  switch (addressClass(address)) {
    case 'A':
      return 8;
    case 'B':
      return 16;
    case 'C':
      return 24;
    default:
      return 32;
  }
}

// Special-purpose ranges, most specific first (RFC 6890 and friends).
const SPECIAL_RANGES = [
  ['255.255.255.255/32', 'Limited broadcast', 'RFC 919'],
  ['0.0.0.0/8', '"This network"', 'RFC 791'],
  ['127.0.0.0/8', 'Loopback', 'RFC 1122'],
  ['169.254.0.0/16', 'Link-local (APIPA)', 'RFC 3927'],
  ['10.0.0.0/8', 'Private', 'RFC 1918'],
  ['172.16.0.0/12', 'Private', 'RFC 1918'],
  ['192.168.0.0/16', 'Private', 'RFC 1918'],
  ['100.64.0.0/10', 'Carrier-grade NAT', 'RFC 6598'],
  ['192.0.0.0/24', 'IETF protocol assignments', 'RFC 6890'],
  ['192.0.2.0/24', 'Documentation (TEST-NET-1)', 'RFC 5737'],
  ['198.51.100.0/24', 'Documentation (TEST-NET-2)', 'RFC 5737'],
  ['203.0.113.0/24', 'Documentation (TEST-NET-3)', 'RFC 5737'],
  ['198.18.0.0/15', 'Benchmarking', 'RFC 2544'],
  ['192.88.99.0/24', '6to4 relay anycast (deprecated)', 'RFC 7526'],
  ['224.0.0.0/4', 'Multicast', 'RFC 5771'],
  ['240.0.0.0/4', 'Reserved', 'RFC 1112'],
].map(([cidr, label, rfc]) => {
  const { address, prefix } = parseCIDR(cidr);
  return { network: address, prefix, label, rfc };
});

/** Describe what kind of address this is: private, loopback, public, and so on. */
export function addressType(address) {
  checkInt(address);
  for (const range of SPECIAL_RANGES) {
    if (inSubnet(address, range.network, range.prefix)) {
      return { label: range.label, rfc: range.rfc, public: false };
    }
  }
  return { label: 'Public (globally routable)', rfc: null, public: true };
}

export function networkAddress(address, prefix) {
  return (address & prefixToMask(prefix)) >>> 0;
}

export function broadcastAddress(address, prefix) {
  return (networkAddress(address, prefix) | wildcardForPrefix(prefix)) >>> 0;
}

export function inSubnet(address, network, prefix) {
  return networkAddress(address, prefix) === networkAddress(network, prefix);
}

export function toBinary(n, bits = 32) {
  return n.toString(2).padStart(bits, '0');
}

/** Binary form "11000000.10101000.00000001.00001010". */
export function toDottedBinary(address) {
  return octets(address)
    .map((o) => toBinary(o, 8))
    .join('.');
}

export function toHex(address) {
  checkInt(address);
  return '0x' + address.toString(16).toUpperCase().padStart(8, '0');
}

/** Reverse DNS name, e.g. 10.1.168.192.in-addr.arpa. */
export function reversePointer(address) {
  return octets(address).reverse().join('.') + '.in-addr.arpa';
}

/** Everything a calculator shows for one address/prefix. */
export function subnetInfo(address, prefix) {
  checkInt(address);
  checkPrefix(prefix);
  const mask = prefixToMask(prefix);
  const wildcard = ~mask >>> 0;
  const network = (address & mask) >>> 0;
  const broadcast = (network | wildcard) >>> 0;
  const total = blockSize(prefix);
  const usable = usableHosts(prefix);
  const firstHost = prefix >= 31 ? network : network + 1;
  const lastHost = prefix >= 31 ? broadcast : broadcast - 1;
  return {
    address,
    prefix,
    mask,
    wildcard,
    network,
    broadcast,
    firstHost,
    lastHost,
    total,
    usable,
    hostBits: 32 - prefix,
    addressClass: addressClass(address),
    type: addressType(address),
    isNetworkAddress: address === network,
    isBroadcastAddress: prefix < 31 && address === broadcast,
    binary: {
      address: toDottedBinary(address),
      mask: toDottedBinary(mask),
      network: toDottedBinary(network),
      broadcast: toDottedBinary(broadcast),
    },
    hex: toHex(address),
    decimal: address,
    reverse: reversePointer(address),
  };
}

/**
 * Split a network into equal subnets of `newPrefix`. Returns the total count and
 * up to `limit` subnets (a /8 split into /30s has four million of them).
 */
export function splitNetwork(address, prefix, newPrefix, { limit = 256 } = {}) {
  checkPrefix(prefix);
  checkPrefix(newPrefix);
  if (newPrefix < prefix) {
    throw new AddressError(`/${newPrefix} is larger than /${prefix}, so it cannot be a subnet of it`);
  }
  const base = networkAddress(address, prefix);
  const count = 2 ** (newPrefix - prefix);
  const size = blockSize(newPrefix);
  const shown = Math.min(count, limit);
  const subnets = [];
  for (let i = 0; i < shown; i++) {
    const network = base + i * size;
    subnets.push({
      index: i,
      network,
      prefix: newPrefix,
      broadcast: network + size - 1,
      firstHost: newPrefix >= 31 ? network : network + 1,
      lastHost: newPrefix >= 31 ? network + size - 1 : network + size - 2,
      usable: usableHosts(newPrefix),
    });
  }
  return { count, size, subnets, truncated: count > shown };
}

/** Express an inclusive address range as the fewest CIDR blocks. */
export function rangeToCIDRs(start, end) {
  checkInt(start);
  checkInt(end);
  if (start > end) throw new AddressError('The range start must not be after its end');
  const blocks = [];
  let cursor = start;
  while (cursor <= end) {
    let size = 1;
    // Grow while the block stays aligned on `cursor` and inside the range.
    while (size < 2 ** 32 && cursor % (size * 2) === 0 && cursor + size * 2 - 1 <= end) {
      size *= 2;
    }
    blocks.push({ network: cursor, prefix: 32 - Math.log2(size) });
    cursor += size;
  }
  return blocks;
}

function toRanges(blocks) {
  return blocks.map(({ address, network, prefix }) => {
    const base = networkAddress(network ?? address, prefix);
    return [base, base + blockSize(prefix) - 1];
  });
}

/**
 * Route aggregation: merge a list of networks into the fewest CIDR blocks that
 * cover exactly the same addresses (no extra addresses added).
 */
export function aggregate(blocks) {
  if (blocks.length === 0) return [];
  const ranges = toRanges(blocks).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [ranges[0].slice()];
  for (const [s, e] of ranges.slice(1)) {
    const last = merged[merged.length - 1];
    if (s <= last[1] + 1) {
      last[1] = Math.max(last[1], e);
    } else {
      merged.push([s, e]);
    }
  }
  return merged.flatMap(([s, e]) => rangeToCIDRs(s, e));
}

/**
 * Supernetting / summarisation: the single smallest block that covers every
 * network given. It may cover extra addresses; `extra` says how many.
 */
export function summarize(blocks) {
  if (blocks.length === 0) throw new AddressError('Add at least one network to summarise');
  const ranges = toRanges(blocks);
  const low = Math.min(...ranges.map((r) => r[0]));
  const high = Math.max(...ranges.map((r) => r[1]));
  let prefix = 32;
  while (prefix > 0 && networkAddress(low, prefix) !== networkAddress(high, prefix)) prefix--;
  const network = networkAddress(low, prefix);
  const covered = aggregate(blocks).reduce((sum, b) => sum + blockSize(b.prefix), 0);
  return {
    network,
    prefix,
    size: blockSize(prefix),
    covered,
    extra: blockSize(prefix) - covered,
    exact: blockSize(prefix) === covered,
  };
}

/** Parse a list of CIDRs separated by commas, spaces or new lines. */
export function parseCIDRList(text) {
  const items = text
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  return items.map((item) => {
    const { address, prefix } = parseCIDR(item.includes('/') ? item : `${item}/32`);
    return { address, prefix, network: networkAddress(address, prefix) };
  });
}
