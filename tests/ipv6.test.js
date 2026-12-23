import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { isIPv6 } from 'node:net';
import { AddressError } from '../src/lib/ipv4.js';
import {
  compressIPv6,
  eui64,
  expandIPv6,
  ipv6Info,
  ipv6Type,
  isValidIPv6,
  multicastScope,
  parseIPv6,
  parseIPv6CIDR,
  parseMAC,
  prefixMask,
  reversePointerV6,
  splitIPv6,
} from '../src/lib/ipv6.js';
import { createRandom } from '../src/lib/random.js';

const short = (s) => compressIPv6(parseIPv6(s));

describe('parse and compress (RFC 5952)', () => {
  test('canonical forms', () => {
    const cases = {
      '2001:0db8:0000:0000:0000:0000:0000:0001': '2001:db8::1',
      '2001:db8:0:0:1:0:0:1': '2001:db8::1:0:0:1', // first of two equal runs
      '2001:db8:0:1:1:1:1:1': '2001:db8:0:1:1:1:1:1', // a single zero group stays
      '2001:DB8::0:0:1': '2001:db8::1',
      'fe80:0:0:0:0:0:0:0': 'fe80::',
      '0:0:0:0:0:0:0:0': '::',
      '0:0:0:0:0:0:0:1': '::1',
      '2001:db8:0:0:0:1:0:0': '2001:db8::1:0:0',
      '1:0:0:2:0:0:0:3': '1:0:0:2::3', // longest run wins
      '::ffff:192.0.2.128': '::ffff:c000:280',
      '[2001:db8::7]': '2001:db8::7',
      '1:2:3:4:5:6:7::': '1:2:3:4:5:6:7:0',
      '::2:3:4:5:6:7:8': '0:2:3:4:5:6:7:8',
    };
    for (const [input, expected] of Object.entries(cases)) assert.equal(short(input), expected, input);
  });

  test('expanded form', () => {
    assert.equal(expandIPv6(parseIPv6('2001:db8::1')), '2001:0db8:0000:0000:0000:0000:0000:0001');
    assert.equal(expandIPv6(0n), '0000:0000:0000:0000:0000:0000:0000:0000');
  });

  test('rejects invalid text, matching node:net on a set of tricky inputs', () => {
    const bad = ['', ':::', '1::2::3', '12345::', '1:2:3:4:5:6:7:8:9', '1:2:3:4:5:6:7', 'g::1', '::1%eth0', '1:2:3:4:5:6:7:8::', '::ffff:1.2.3', '1.2.3.4', 'fe80::/64'];
    for (const s of bad) {
      assert.throws(() => parseIPv6(s), AddressError, s);
      assert.equal(isValidIPv6(s), false);
    }
    const good = ['::', '::1', '1::', '2001:db8::ff00:42:8329', '::ffff:10.0.0.1', '64:ff9b::192.0.2.33', 'a:b:c:d:e:f:1:2'];
    for (const s of good) {
      assert.equal(isValidIPv6(s), true, s);
      assert.equal(isIPv6(s), true, s);
    }
    assert.throws(() => parseIPv6(5), AddressError);
  });

  test('random values survive compress -> parse and are accepted by node:net', () => {
    const rng = createRandom(21);
    for (let i = 0; i < 2000; i++) {
      let v = 0n;
      for (let g = 0; g < 8; g++) v = (v << 16n) | BigInt(rng.next() < 0.4 ? 0 : rng.int(0, 0xffff));
      const s = compressIPv6(v);
      assert.equal(parseIPv6(s), v);
      assert.equal(parseIPv6(expandIPv6(v)), v);
      assert.ok(isIPv6(s), s);
      assert.ok(!/(^|:)0[0-9a-f]/.test(s), `no leading zeros in ${s}`);
      assert.ok(s.split('::').length <= 2);
    }
  });
});

describe('prefixes and info', () => {
  test('prefixMask', () => {
    assert.equal(prefixMask(0), 0n);
    assert.equal(compressIPv6(prefixMask(64)), 'ffff:ffff:ffff:ffff::');
    assert.equal(compressIPv6(prefixMask(10)), 'ffc0::');
    assert.throws(() => prefixMask(129), AddressError);
  });

  test('parseIPv6CIDR', () => {
    assert.deepEqual(parseIPv6CIDR('2001:db8::/32'), { address: parseIPv6('2001:db8::'), prefix: 32, assumed: false });
    assert.equal(parseIPv6CIDR('::1').prefix, 128);
    assert.equal(parseIPv6CIDR('::1').assumed, true);
    assert.throws(() => parseIPv6CIDR('2001:db8::/abc'), AddressError);
    assert.throws(() => parseIPv6CIDR('2001:db8::/200'), AddressError);
    assert.throws(() => parseIPv6CIDR(null), AddressError);
  });

  test('ipv6Info for a /64 LAN', () => {
    const i = ipv6Info(parseIPv6('2001:db8:acad:10::25'), 64);
    assert.equal(i.networkCompressed, '2001:db8:acad:10::');
    assert.equal(i.lastCompressed, '2001:db8:acad:10:ffff:ffff:ffff:ffff');
    assert.equal(i.total, 2n ** 64n);
    assert.equal(i.subnets64, 1n);
    assert.equal(i.type, 'Documentation');
    assert.equal(i.interfaceId, '0000:0000:0000:0025');
    assert.equal(i.scope, null);
  });

  test('a /48 holds 65,536 /64s', () => {
    assert.equal(ipv6Info(parseIPv6('2001:db8:1::'), 48).subnets64, 65536n);
    assert.equal(ipv6Info(parseIPv6('2001:db8:1::'), 96).subnets64, 0n);
  });

  test('address types and multicast scope', () => {
    const t = (s) => ipv6Type(parseIPv6(s));
    assert.equal(t('::'), 'Unspecified');
    assert.equal(t('::1'), 'Loopback');
    assert.equal(t('fe80::1'), 'Link-local unicast');
    assert.equal(t('febf::1'), 'Link-local unicast');
    assert.equal(t('fd12:3456::1'), 'Unique local (ULA)');
    assert.equal(t('ff02::1'), 'Multicast');
    assert.equal(t('2607:f8b0::1'), 'Global unicast');
    assert.equal(t('2001:db8::1'), 'Documentation');
    assert.equal(t('2002:c000:204::1'), '6to4');
    assert.equal(t('::ffff:1.2.3.4'), 'IPv4-mapped');
    assert.equal(t('4000::1'), 'Reserved');
    assert.equal(multicastScope(parseIPv6('ff02::1')), 'Link-local');
    assert.equal(multicastScope(parseIPv6('ff0e::1')), 'Global');
    assert.equal(multicastScope(parseIPv6('ff03::1')), 'Scope 3');
    assert.equal(multicastScope(parseIPv6('2001:db8::')), null);
    assert.equal(ipv6Info(parseIPv6('::ffff:192.0.2.1'), 128).embeddedIPv4, '192.0.2.1');
    assert.equal(ipv6Info(parseIPv6('64:ff9b::198.51.100.7'), 96).embeddedIPv4, '198.51.100.7');
  });

  test('reverse pointer', () => {
    assert.equal(
      reversePointerV6(parseIPv6('2001:db8::567:89ab')),
      'b.a.9.8.7.6.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.b.d.0.1.0.0.2.ip6.arpa',
    );
  });

  test('splitIPv6', () => {
    const r = splitIPv6(parseIPv6('2001:db8:acad::'), 48, 52);
    assert.equal(r.count, 16n);
    assert.equal(r.subnets[0].text, '2001:db8:acad::/52');
    assert.equal(r.subnets[1].text, '2001:db8:acad:1000::/52');
    assert.equal(r.subnets[15].text, '2001:db8:acad:f000::/52');
    const big = splitIPv6(parseIPv6('2001:db8::'), 32, 64, { limit: 4 });
    assert.equal(big.count, 2n ** 32n);
    assert.equal(big.subnets.length, 4);
    assert.equal(big.truncated, true);
    assert.throws(() => splitIPv6(0n, 64, 48), AddressError);
  });
});

describe('EUI-64 (SLAAC)', () => {
  test('textbook example', () => {
    const r = eui64('00:1A:2B:3C:4D:5E', '2001:db8:1:2::/64');
    assert.equal(r.interfaceId, '021a:2bff:fe3c:4d5e');
    assert.equal(r.compressed, '2001:db8:1:2:21a:2bff:fe3c:4d5e');
    assert.deepEqual(r.flippedByte, { before: 0x00, after: 0x02 });
  });

  test('flips the bit back off for locally administered MACs and accepts other notations', () => {
    assert.equal(eui64('02-00-5e-10-00-01').compressed, 'fe80::5eff:fe10:1');
    assert.deepEqual(parseMAC('0011.2233.4455'), [0, 0x11, 0x22, 0x33, 0x44, 0x55]);
    assert.deepEqual(parseMAC('001122334455'), [0, 0x11, 0x22, 0x33, 0x44, 0x55]);
    assert.throws(() => parseMAC('00:11:22:33:44'), AddressError);
    assert.throws(() => parseMAC('zz:11:22:33:44:55'), AddressError);
    assert.throws(() => eui64('00:11:22:33:44:55', '2001:db8::/48'), /\/64/);
  });
});
