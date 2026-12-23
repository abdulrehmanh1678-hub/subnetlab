// Practice drills: generated questions, answer checking, worked explanations and scoring.
import {
  blockSize,
  formatCIDR,
  formatIPv4,
  inSubnet,
  maskToPrefix,
  octets,
  parseIPv4,
  prefixForHosts,
  prefixToMask,
  subnetInfo,
  toBinary,
  usableHosts,
} from './ipv4.js';
import { compressIPv6, expandIPv6, parseIPv6 } from './ipv6.js';
import { createRandom } from './random.js';

export const LEVELS = {
  beginner: {
    label: 'Beginner',
    prefixes: [8, 16, 24, 25, 26, 27, 28, 29, 30],
    kinds: ['hosts', 'mask', 'bin-to-dec', 'dec-to-bin', 'network', 'broadcast'],
  },
  intermediate: {
    label: 'Intermediate',
    prefixes: range(17, 30),
    kinds: [
      'network',
      'broadcast',
      'first-host',
      'last-host',
      'hosts',
      'prefix-from-mask',
      'prefix-for-hosts',
      'same-subnet',
      'subnet-count',
    ],
  },
  advanced: {
    label: 'Advanced',
    prefixes: range(9, 30),
    kinds: [
      'network',
      'broadcast',
      'first-host',
      'last-host',
      'prefix-for-hosts',
      'same-subnet',
      'subnet-count',
      'mask',
      'ipv6-compress',
    ],
  },
};

export const KIND_LABELS = {
  network: 'Network address',
  broadcast: 'Broadcast address',
  'first-host': 'First usable host',
  'last-host': 'Last usable host',
  hosts: 'Usable hosts',
  mask: 'Subnet mask',
  'prefix-from-mask': 'Prefix length',
  'prefix-for-hosts': 'Right-size a subnet',
  'bin-to-dec': 'Binary to decimal',
  'dec-to-bin': 'Decimal to binary',
  'same-subnet': 'Same subnet?',
  'subnet-count': 'Count subnets',
  'ipv6-compress': 'Shorten IPv6',
};

function range(a, b) {
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

function randomHostAddress(rng) {
  let first;
  do first = rng.int(1, 223);
  while (first === 127);
  return ((first * 256 + rng.int(0, 255)) * 256 + rng.int(0, 255)) * 256 + rng.int(0, 255);
}

const ordinal = (n) => ['first', 'second', 'third', 'fourth'][n];

/** Worked steps for finding the network and broadcast with the "block size" method. */
export function explainSubnet(address, prefix) {
  const info = subnetInfo(address, prefix);
  const mask = formatIPv4(info.mask);
  const steps = [`/${prefix} means the mask is ${mask}: ${prefix} network bits and ${32 - prefix} host bits.`];
  if (prefix % 8 === 0) {
    steps.push(
      prefix === 0
        ? 'Every bit is a host bit, so the network is 0.0.0.0 and the broadcast is 255.255.255.255.'
        : `The mask ends on an octet boundary, so keep the first ${prefix / 8} octet(s) and set the rest to 0 for the network and to 255 for the broadcast.`,
    );
  } else {
    const idx = Math.floor(prefix / 8);
    const maskOctet = octets(info.mask)[idx];
    const step = 256 - maskOctet;
    const value = octets(address)[idx];
    const start = Math.floor(value / step) * step;
    steps.push(
      `The interesting octet is the ${ordinal(idx)} one (mask value ${maskOctet}), so subnets go up in blocks of 256 - ${maskOctet} = ${step}.`,
      `${value} falls in the block ${start} to ${start + step - 1}.`,
    );
  }
  steps.push(`Network ${formatIPv4(info.network)}, broadcast ${formatIPv4(info.broadcast)}.`);
  if (prefix < 31) {
    steps.push(`Usable hosts run from ${formatIPv4(info.firstHost)} to ${formatIPv4(info.lastHost)}: 2^${32 - prefix} - 2 = ${info.usable.toLocaleString('en-US')}.`);
  }
  return steps;
}

const normalise = (s) => String(s ?? '').trim();

function addressAnswer(expected) {
  return (input) => {
    try {
      return { correct: parseIPv4(normalise(input)) === expected };
    } catch {
      return { correct: false, note: 'Write a dotted address such as 10.0.0.0.' };
    }
  };
}

function numberAnswer(expected) {
  return (input) => {
    const s = normalise(input).replace(/[,\s_]/g, '');
    if (!/^\d+$/.test(s)) return { correct: false, note: 'Write a whole number.' };
    return { correct: Number(s) === expected };
  };
}

function prefixAnswer(expected) {
  return (input) => {
    const s = normalise(input).replace(/^\//, '');
    if (!/^\d{1,2}$/.test(s)) return { correct: false, note: 'Write a prefix such as /26.' };
    return { correct: Number(s) === expected };
  };
}

function binaryAnswer(expected) {
  return (input) => {
    const s = normalise(input).replace(/[\s_]/g, '');
    if (!/^[01]{1,8}$/.test(s)) return { correct: false, note: 'Write up to 8 bits of 0 and 1.' };
    const ok = parseInt(s, 2) === expected;
    return { correct: ok, note: ok && s.length !== 8 ? 'Right value. In an address, octets are written with all 8 bits.' : undefined };
  };
}

function yesNoAnswer(expected) {
  return (input) => {
    const s = normalise(input).toLowerCase();
    if (!['y', 'yes', 'n', 'no', 'true', 'false'].includes(s)) return { correct: false, note: 'Answer yes or no.' };
    return { correct: ['y', 'yes', 'true'].includes(s) === expected };
  };
}

/** Build one question of the given kind. Pure given the RNG. */
export function makeQuestion(kind, rng, level = 'intermediate') {
  const prefixes = LEVELS[level]?.prefixes ?? LEVELS.intermediate.prefixes;
  const prefix = rng.pick(prefixes);
  const address = randomHostAddress(rng);
  const info = subnetInfo(address, prefix);
  const cidr = formatCIDR(address, prefix);
  const base = { kind, title: KIND_LABELS[kind] };

  switch (kind) {
    case 'network':
    case 'broadcast':
    case 'first-host':
    case 'last-host': {
      // Keep first/last host questions away from /31 and /32 where they blur.
      const field = { network: 'network', broadcast: 'broadcast', 'first-host': 'firstHost', 'last-host': 'lastHost' }[kind];
      const words = {
        network: 'network address',
        broadcast: 'broadcast address',
        'first-host': 'first usable host address',
        'last-host': 'last usable host address',
      }[kind];
      const expected = info[field];
      return {
        ...base,
        prompt: `What is the ${words} of ${cidr}?`,
        placeholder: 'e.g. 192.168.1.0',
        answer: formatIPv4(expected),
        check: addressAnswer(expected),
        explanation: explainSubnet(address, prefix),
      };
    }
    case 'hosts': {
      const expected = usableHosts(prefix, { rfc3021: false });
      return {
        ...base,
        prompt: `How many usable host addresses does a /${prefix} network have?`,
        placeholder: 'a number',
        answer: expected.toLocaleString('en-US'),
        check: numberAnswer(expected),
        explanation: [
          `/${prefix} leaves ${32 - prefix} host bits.`,
          `2^${32 - prefix} = ${blockSize(prefix).toLocaleString('en-US')} addresses, minus the network and broadcast addresses = ${expected.toLocaleString('en-US')}.`,
        ],
      };
    }
    case 'mask': {
      const expected = prefixToMask(prefix);
      return {
        ...base,
        prompt: `Write the subnet mask for /${prefix} in dotted decimal.`,
        placeholder: 'e.g. 255.255.255.0',
        answer: formatIPv4(expected),
        check: addressAnswer(expected),
        explanation: [
          `/${prefix} is ${prefix} ones followed by ${32 - prefix} zeros.`,
          `In octets: ${octets(expected)
            .map((o) => toBinary(o, 8))
            .join('.')} = ${formatIPv4(expected)}.`,
        ],
      };
    }
    case 'prefix-from-mask': {
      const mask = prefixToMask(prefix);
      return {
        ...base,
        prompt: `What prefix length matches the mask ${formatIPv4(mask)}?`,
        placeholder: 'e.g. /24',
        answer: `/${maskToPrefix(mask)}`,
        check: prefixAnswer(prefix),
        explanation: [`Count the 1 bits: ${octets(mask).map((o) => toBinary(o, 8)).join('.')} has ${prefix} of them.`],
      };
    }
    case 'prefix-for-hosts': {
      const maxPrefix = Math.max(...prefixes.filter((p) => p <= 30));
      const minPrefix = Math.max(Math.min(...prefixes), 16);
      const target = rng.int(minPrefix, maxPrefix);
      const hi = usableHosts(target, { rfc3021: false });
      const lo = target === 30 ? 1 : usableHosts(target + 1, { rfc3021: false }) + 1;
      const hosts = rng.int(lo, hi);
      const expected = prefixForHosts(hosts);
      const hostBits = 32 - expected;
      return {
        ...base,
        prompt: `A LAN needs ${hosts.toLocaleString('en-US')} hosts. What is the longest prefix (smallest subnet) that fits?`,
        placeholder: 'e.g. /26',
        answer: `/${expected}`,
        check: prefixAnswer(expected),
        explanation: [
          `Find the smallest h where 2^h - 2 >= ${hosts.toLocaleString('en-US')}.`,
          `h = ${hostBits}: 2^${hostBits} - 2 = ${(2 ** hostBits - 2).toLocaleString('en-US')}${hostBits > 2 ? `, while h = ${hostBits - 1} gives only ${(2 ** (hostBits - 1) - 2).toLocaleString('en-US')}` : ''}.`,
          `32 - ${hostBits} = /${expected}.`,
        ],
      };
    }
    case 'bin-to-dec': {
      const value = rng.int(0, 255);
      const bits = toBinary(value, 8);
      return {
        ...base,
        prompt: `Convert the octet ${bits} to decimal.`,
        placeholder: '0-255',
        answer: String(value),
        check: numberAnswer(value),
        explanation: [placeValueLine(value)],
      };
    }
    case 'dec-to-bin': {
      const value = rng.int(0, 255);
      return {
        ...base,
        prompt: `Write ${value} as an 8-bit binary octet.`,
        placeholder: 'e.g. 11000000',
        answer: toBinary(value, 8),
        check: binaryAnswer(value),
        explanation: [placeValueLine(value)],
      };
    }
    case 'same-subnet': {
      const other = rng.bool() ? info.network + rng.int(0, info.total - 1) : randomNear(address, prefix, rng);
      const expected = inSubnet(address, other, prefix);
      return {
        ...base,
        prompt: `With a /${prefix} mask, are ${formatIPv4(address)} and ${formatIPv4(other)} on the same subnet?`,
        placeholder: 'yes or no',
        answer: expected ? 'Yes' : 'No',
        check: yesNoAnswer(expected),
        explanation: [
          `${formatIPv4(address)} is in ${formatCIDR(info.network, prefix)}.`,
          `${formatIPv4(other)} is in ${formatCIDR(subnetInfo(other, prefix).network, prefix)}.`,
          expected ? 'Same network address, so they are on the same subnet.' : 'Different network addresses, so a router is needed between them.',
        ],
      };
    }
    case 'subnet-count': {
      const from = rng.pick(prefixes.filter((p) => p <= 28));
      const to = rng.int(from + 1, Math.min(from + 8, 30));
      const expected = 2 ** (to - from);
      return {
        ...base,
        prompt: `How many /${to} subnets fit in one /${from} network?`,
        placeholder: 'a number',
        answer: expected.toLocaleString('en-US'),
        check: numberAnswer(expected),
        explanation: [`Going from /${from} to /${to} borrows ${to - from} bits.`, `2^${to - from} = ${expected.toLocaleString('en-US')} subnets.`],
      };
    }
    case 'ipv6-compress': {
      const groups = Array.from({ length: 8 }, () => (rng.next() < 0.45 ? 0 : rng.int(0, rng.bool() ? 0xff : 0xffff)));
      groups[0] = 0x2001;
      groups[1] = 0xdb8;
      const text = groups.map((g) => g.toString(16)).join(':');
      const value = parseIPv6(text);
      const expected = compressIPv6(value);
      return {
        ...base,
        prompt: `Write ${expandIPv6(value)} in its shortest standard form.`,
        placeholder: 'e.g. 2001:db8::1',
        answer: expected,
        check: (input) => {
          const s = normalise(input).toLowerCase();
          if (s === expected) return { correct: true };
          try {
            if (parseIPv6(s) === value) {
              return { correct: false, note: 'Same address, but not the standard short form. Drop every leading zero and use "::" once, on the longest run of zero groups.' };
            }
          } catch {
            // fall through
          }
          return { correct: false };
        },
        explanation: [
          'Drop leading zeros in every group.',
          'Replace the longest run of two or more all-zero groups with "::" (the first one if there is a tie).',
          'Use lower-case hex digits.',
        ],
      };
    }
    default:
      throw new Error(`Unknown question kind: ${kind}`);
  }
}

function randomNear(address, prefix, rng) {
  // An address one or two blocks away, so "no" answers are not too obvious.
  const size = blockSize(prefix);
  const shift = (rng.bool() ? 1 : -1) * size * rng.int(1, 2) + rng.int(0, size - 1);
  const target = address + shift;
  return target < 0 || target > 0xffffffff ? address : target;
}

function placeValueLine(value) {
  const places = [128, 64, 32, 16, 8, 4, 2, 1];
  const used = places.filter((p) => value & p);
  return `Place values 128 64 32 16 8 4 2 1 give ${toBinary(value, 8)}: ${used.length ? used.join(' + ') : '0'} = ${value}.`;
}

/** A scored run of questions. Storage is optional (any object with getItem/setItem). */
export class DrillSession {
  constructor({ level = 'beginner', length = 10, seed, storage = null, kinds } = {}) {
    if (!LEVELS[level]) throw new Error(`Unknown level: ${level}`);
    this.level = level;
    this.length = length;
    this.kinds = kinds?.length ? kinds : LEVELS[level].kinds;
    this.rng = createRandom(seed ?? Date.now());
    this.storage = storage;
    this.asked = 0;
    this.correct = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.score = 0;
    this.history = [];
    this.current = null;
  }

  get finished() {
    return this.asked >= this.length && this.current === null;
  }

  get accuracy() {
    return this.asked === 0 ? 0 : this.correct / this.asked;
  }

  get bestScore() {
    try {
      return Number(this.storage?.getItem(`subnetlab:best:${this.level}`)) || 0;
    } catch {
      return 0;
    }
  }

  next() {
    if (this.current) return this.current;
    if (this.asked >= this.length) return null;
    this.current = makeQuestion(this.rng.pick(this.kinds), this.rng, this.level);
    return this.current;
  }

  answer(input) {
    const q = this.current;
    if (!q) throw new Error('No question is waiting for an answer');
    const { correct, note } = q.check(input);
    this.asked++;
    let points = 0;
    if (correct) {
      this.correct++;
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      points = 10 + 2 * (Math.min(this.streak, 6) - 1);
      this.score += points;
    } else {
      this.streak = 0;
    }
    const result = { correct, note, expected: q.answer, explanation: q.explanation, points, question: q, given: String(input ?? '') };
    this.history.push(result);
    this.current = null;
    if (this.asked >= this.length) this.saveBest();
    return result;
  }

  skip() {
    return this.answer('');
  }

  saveBest() {
    try {
      if (this.storage && this.score > this.bestScore) {
        this.storage.setItem(`subnetlab:best:${this.level}`, String(this.score));
        return true;
      }
    } catch {
      // Storage can be full or blocked (private browsing); scoring still works.
    }
    return false;
  }

  summary() {
    const byKind = {};
    for (const h of this.history) {
      const k = (byKind[h.question.kind] ??= { asked: 0, correct: 0, label: h.question.title });
      k.asked++;
      if (h.correct) k.correct++;
    }
    const weakest = Object.entries(byKind)
      .filter(([, v]) => v.correct < v.asked)
      .sort((a, b) => a[1].correct / a[1].asked - b[1].correct / b[1].asked)
      .map(([kind, v]) => ({ kind, ...v }));
    return {
      asked: this.asked,
      correct: this.correct,
      accuracy: this.accuracy,
      score: this.score,
      bestStreak: this.bestStreak,
      bestScore: Math.max(this.bestScore, this.score),
      byKind,
      weakest,
    };
  }
}
