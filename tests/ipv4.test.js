import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BlockList } from 'node:net';
import {
  AddressError,
  addressClass,
  addressType,
  aggregate,
  blockSize,
  broadcastAddress,
  classfulPrefix,
  formatCIDR,
  formatIPv4,
  inSubnet,
  isValidIPv4,
  maskToPrefix,
  networkAddress,
  parseCIDR,
  parseCIDRList,
  parseIPv4,
  popcount,
  prefixForHosts,
  prefixForSubnets,
  prefixToMask,
  rangeToCIDRs,
  reversePointer,
  splitNetwork,
  subnetInfo,
  summarize,
  toDottedBinary,
  toHex,
  usableHosts,
  wildcardForPrefix,
} from '../src/lib/ipv4.js';
import { createRandom } from '../src/lib/random.js';

const ip = parseIPv4;
const fmt = formatIPv4;

describe('parseIPv4 / formatIPv4', () => {
  test('round-trips edge addresses', () => {
    for (const s of ['0.0.0.0', '255.255.255.255', '192.168.1.10', '10.0.0.1', '1.2.3.4']) {
      assert.equal(fmt(ip(s)), s);
    }
    assert.equal(ip('255.255.255.255'), 0xffffffff);
    assert.equal(ip(' 10.0.0.1 '), 0x0a000001);
  });

  test('rejects malformed input with a clear message', () => {
    for (const bad of ['', '1.2.3', '1.2.3.4.5', '256.1.1.1', '1.2.3.-1', 'a.b.c.d', '1..2.3', '1.2.3.4 ', '01.2.3.4', '1.2.3.0x1']) {
      if (bad === '1.2.3.4 ') continue; // trailing space is trimmed and allowed
      assert.throws(() => ip(bad), AddressError, bad);
    }
    assert.throws(() => ip(42), AddressError);
    assert.throws(() => ip('010.1.1.1'), /leading zero/);
    assert.equal(isValidIPv4('8.8.8.8'), true);
    assert.equal(isValidIPv4('8.8.8'), false);
  });

  test('formatIPv4 refuses out-of-range numbers', () => {
    assert.throws(() => fmt(-1), AddressError);
    assert.throws(() => fmt(2 ** 32), AddressError);
    assert.throws(() => fmt(1.5), AddressError);
  });

  test('random round trip', () => {
    const rng = createRandom(7);
    for (let i = 0; i < 2000; i++) {
      const n = Math.floor(rng.next() * 2 ** 32);
      assert.equal(ip(fmt(n)), n);
    }
  });
});

describe('masks and prefixes', () => {
  test('prefixToMask and maskToPrefix agree for every prefix', () => {
    for (let p = 0; p <= 32; p++) {
      const mask = prefixToMask(p);
      assert.equal(maskToPrefix(mask), p);
      assert.equal(popcount(mask), p);
      assert.equal((mask + wildcardForPrefix(p)) >>> 0, 0xffffffff);
    }
    assert.equal(fmt(prefixToMask(0)), '0.0.0.0');
    assert.equal(fmt(prefixToMask(20)), '255.255.240.0');
    assert.equal(fmt(prefixToMask(32)), '255.255.255.255');
    assert.equal(fmt(wildcardForPrefix(22)), '0.0.3.255');
  });

  test('non-contiguous masks are rejected', () => {
    assert.throws(() => maskToPrefix(ip('255.0.255.0')), /contiguous/);
    assert.throws(() => maskToPrefix(ip('0.0.0.255')), /contiguous/);
    assert.throws(() => prefixToMask(33), AddressError);
    assert.throws(() => prefixToMask(-1), AddressError);
    assert.throws(() => prefixToMask(24.5), AddressError);
  });

  test('host counts follow RFC 3021 unless asked for the textbook rule', () => {
    assert.equal(usableHosts(24), 254);
    assert.equal(usableHosts(30), 2);
    assert.equal(usableHosts(31), 2);
    assert.equal(usableHosts(32), 1);
    assert.equal(usableHosts(31, { rfc3021: false }), 0);
    assert.equal(usableHosts(32, { rfc3021: false }), 0);
    assert.equal(usableHosts(0), 2 ** 32 - 2);
    assert.equal(blockSize(26), 64);
  });

  test('prefixForHosts uses 2^h - 2 >= hosts', () => {
    const cases = { 1: 30, 2: 30, 3: 29, 6: 29, 7: 28, 14: 28, 15: 27, 50: 26, 62: 26, 63: 25, 126: 25, 127: 24, 254: 24, 255: 23, 1000: 22, 16777214: 8 };
    for (const [hosts, prefix] of Object.entries(cases)) assert.equal(prefixForHosts(Number(hosts)), prefix, `hosts ${hosts}`);
    assert.throws(() => prefixForHosts(0), AddressError);
    assert.throws(() => prefixForHosts(2 ** 32), AddressError);
    for (let h = 1; h < 5000; h += 37) {
      const p = prefixForHosts(h);
      assert.ok(2 ** (32 - p) - 2 >= h);
      assert.ok(p === 30 || 2 ** (32 - p - 1) - 2 < h);
    }
  });

  test('prefixForSubnets borrows enough bits', () => {
    assert.deepEqual(prefixForSubnets(24, 4), { bits: 2, prefix: 26, subnets: 4 });
    assert.deepEqual(prefixForSubnets(24, 5), { bits: 3, prefix: 27, subnets: 8 });
    assert.deepEqual(prefixForSubnets(16, 1), { bits: 0, prefix: 16, subnets: 1 });
    assert.throws(() => prefixForSubnets(30, 8), AddressError);
    assert.throws(() => prefixForSubnets(24, 0), AddressError);
  });
});

describe('parseCIDR', () => {
  test('reads slash, dotted-mask and space forms', () => {
    assert.deepEqual(parseCIDR('192.168.1.10/24'), { address: ip('192.168.1.10'), prefix: 24, assumed: false });
    assert.deepEqual(parseCIDR('192.168.1.10/255.255.255.0'), { address: ip('192.168.1.10'), prefix: 24, assumed: false });
    assert.deepEqual(parseCIDR('172.16.45.200 255.255.240.0'), { address: ip('172.16.45.200'), prefix: 20, assumed: false });
    assert.deepEqual(parseCIDR('  10.1.2.3  /  8 '), { address: ip('10.1.2.3'), prefix: 8, assumed: false });
  });

  test('assumes the classful default when no prefix is given', () => {
    assert.equal(parseCIDR('10.1.2.3').prefix, 8);
    assert.equal(parseCIDR('172.16.0.1').prefix, 16);
    assert.equal(parseCIDR('192.168.0.1').prefix, 24);
    assert.equal(parseCIDR('224.0.0.5').prefix, 32);
    assert.equal(parseCIDR('192.168.0.1').assumed, true);
  });

  test('rejects bad prefixes', () => {
    for (const bad of ['1.2.3.4/33', '1.2.3.4/', '1.2.3.4/a', '1.2.3.4/24/8', '1.2.3.4/255.0.255.0', '', '1.2.3.4 1 2']) {
      assert.throws(() => parseCIDR(bad), AddressError, bad);
    }
    assert.throws(() => parseCIDR(null), AddressError);
  });
});

describe('subnetInfo', () => {
  test('textbook example 172.16.45.200/20', () => {
    const i = subnetInfo(ip('172.16.45.200'), 20);
    assert.equal(fmt(i.network), '172.16.32.0');
    assert.equal(fmt(i.broadcast), '172.16.47.255');
    assert.equal(fmt(i.firstHost), '172.16.32.1');
    assert.equal(fmt(i.lastHost), '172.16.47.254');
    assert.equal(fmt(i.mask), '255.255.240.0');
    assert.equal(fmt(i.wildcard), '0.0.15.255');
    assert.equal(i.total, 4096);
    assert.equal(i.usable, 4094);
    assert.equal(i.addressClass, 'B');
    assert.equal(i.type.label, 'Private');
    assert.equal(i.binary.mask, '11111111.11111111.11110000.00000000');
    assert.equal(i.hex, '0xAC102DC8');
    assert.equal(i.reverse, '200.45.16.172.in-addr.arpa');
    assert.equal(i.isNetworkAddress, false);
  });

  test('/31 and /32 edge cases', () => {
    const p2p = subnetInfo(ip('10.0.0.1'), 31);
    assert.equal(fmt(p2p.firstHost), '10.0.0.0');
    assert.equal(fmt(p2p.lastHost), '10.0.0.1');
    assert.equal(p2p.usable, 2);
    assert.equal(p2p.isBroadcastAddress, false);
    const host = subnetInfo(ip('8.8.8.8'), 32);
    assert.equal(host.firstHost, host.lastHost);
    assert.equal(host.total, 1);
    const all = subnetInfo(ip('1.2.3.4'), 0);
    assert.equal(fmt(all.network), '0.0.0.0');
    assert.equal(fmt(all.broadcast), '255.255.255.255');
  });

  test('flags network and broadcast addresses', () => {
    assert.equal(subnetInfo(ip('192.168.1.0'), 24).isNetworkAddress, true);
    assert.equal(subnetInfo(ip('192.168.1.255'), 24).isBroadcastAddress, true);
  });

  test('matches a string-based binary oracle on random input', () => {
    const rng = createRandom(99);
    for (let i = 0; i < 3000; i++) {
      const a = Math.floor(rng.next() * 2 ** 32);
      const p = rng.int(0, 32);
      const bits = a.toString(2).padStart(32, '0');
      const net = parseInt(bits.slice(0, p).padEnd(32, '0'), 2);
      const bc = parseInt(bits.slice(0, p).padEnd(32, '1'), 2);
      const info = subnetInfo(a, p);
      assert.equal(info.network, net);
      assert.equal(info.broadcast, bc);
      assert.equal(networkAddress(a, p), net);
      assert.equal(broadcastAddress(a, p), bc);
      assert.equal(info.binary.address.replace(/\./g, ''), bits);
    }
  });

  test('inSubnet agrees with node:net BlockList', () => {
    const rng = createRandom(3);
    for (let i = 0; i < 500; i++) {
      const net = Math.floor(rng.next() * 2 ** 32);
      const p = rng.int(1, 32);
      const list = new BlockList();
      list.addSubnet(fmt(networkAddress(net, p)), p, 'ipv4');
      for (let j = 0; j < 5; j++) {
        const probe = rng.bool() ? networkAddress(net, p) + Math.floor(rng.next() * blockSize(p)) : Math.floor(rng.next() * 2 ** 32);
        assert.equal(inSubnet(probe, net, p), list.check(fmt(probe), 'ipv4'));
      }
    }
  });
});

describe('classification', () => {
  test('address classes', () => {
    assert.equal(addressClass(ip('9.0.0.1')), 'A');
    assert.equal(addressClass(ip('128.0.0.1')), 'B');
    assert.equal(addressClass(ip('223.255.255.255')), 'C');
    assert.equal(addressClass(ip('224.0.0.1')), 'D');
    assert.equal(addressClass(ip('250.0.0.1')), 'E');
    assert.equal(classfulPrefix(ip('240.0.0.1')), 32);
  });

  test('special-purpose ranges', () => {
    const t = (s) => addressType(ip(s)).label;
    assert.equal(t('10.255.0.1'), 'Private');
    assert.equal(t('172.31.255.255'), 'Private');
    assert.equal(t('172.32.0.1'), 'Public (globally routable)');
    assert.equal(t('192.168.0.1'), 'Private');
    assert.equal(t('127.0.0.1'), 'Loopback');
    assert.equal(t('169.254.10.10'), 'Link-local (APIPA)');
    assert.equal(t('100.64.0.1'), 'Carrier-grade NAT');
    assert.equal(t('100.128.0.1'), 'Public (globally routable)');
    assert.equal(t('192.0.2.55'), 'Documentation (TEST-NET-1)');
    assert.equal(t('198.51.100.1'), 'Documentation (TEST-NET-2)');
    assert.equal(t('203.0.113.9'), 'Documentation (TEST-NET-3)');
    assert.equal(t('198.19.0.1'), 'Benchmarking');
    assert.equal(t('224.0.0.251'), 'Multicast');
    assert.equal(t('255.255.255.255'), 'Limited broadcast');
    assert.equal(t('250.1.1.1'), 'Reserved');
    assert.equal(t('0.1.2.3'), '"This network"');
    assert.equal(addressType(ip('8.8.8.8')).public, true);
    assert.equal(addressType(ip('10.0.0.1')).rfc, 'RFC 1918');
  });

  test('representations', () => {
    assert.equal(toDottedBinary(ip('192.168.1.10')), '11000000.10101000.00000001.00001010');
    assert.equal(toHex(ip('10.0.0.255')), '0x0A0000FF');
    assert.equal(reversePointer(ip('192.0.2.1')), '1.2.0.192.in-addr.arpa');
    assert.equal(formatCIDR(ip('10.0.0.0'), 8), '10.0.0.0/8');
  });
});

describe('splitNetwork', () => {
  test('splits a /24 into four /26', () => {
    const r = splitNetwork(ip('192.168.1.77'), 24, 26);
    assert.equal(r.count, 4);
    assert.equal(r.size, 64);
    assert.equal(r.truncated, false);
    assert.deepEqual(
      r.subnets.map((s) => formatCIDR(s.network, s.prefix)),
      ['192.168.1.0/26', '192.168.1.64/26', '192.168.1.128/26', '192.168.1.192/26'],
    );
    assert.equal(fmt(r.subnets[1].firstHost), '192.168.1.65');
    assert.equal(fmt(r.subnets[1].lastHost), '192.168.1.126');
    assert.equal(fmt(r.subnets[3].broadcast), '192.168.1.255');
  });

  test('limits huge splits and handles /31 rows', () => {
    const r = splitNetwork(ip('10.0.0.0'), 8, 30, { limit: 10 });
    assert.equal(r.count, 2 ** 22);
    assert.equal(r.subnets.length, 10);
    assert.equal(r.truncated, true);
    const p2p = splitNetwork(ip('10.0.0.0'), 30, 31);
    assert.equal(fmt(p2p.subnets[1].firstHost), '10.0.0.2');
    assert.equal(fmt(p2p.subnets[1].lastHost), '10.0.0.3');
    assert.throws(() => splitNetwork(ip('10.0.0.0'), 24, 20), AddressError);
  });
});

describe('ranges, aggregation and summarisation', () => {
  const cidrs = (blocks) => blocks.map((b) => formatCIDR(b.network, b.prefix));

  test('rangeToCIDRs known cases', () => {
    assert.deepEqual(cidrs(rangeToCIDRs(ip('10.0.0.5'), ip('10.0.0.70'))), [
      '10.0.0.5/32',
      '10.0.0.6/31',
      '10.0.0.8/29',
      '10.0.0.16/28',
      '10.0.0.32/27',
      '10.0.0.64/30',
      '10.0.0.68/31',
      '10.0.0.70/32',
    ]);
    assert.deepEqual(cidrs(rangeToCIDRs(0, 0xffffffff)), ['0.0.0.0/0']);
    assert.deepEqual(cidrs(rangeToCIDRs(ip('1.1.1.1'), ip('1.1.1.1'))), ['1.1.1.1/32']);
    assert.throws(() => rangeToCIDRs(10, 5), AddressError);
  });

  test('rangeToCIDRs covers exactly the range, with aligned blocks (random)', () => {
    const rng = createRandom(11);
    for (let i = 0; i < 300; i++) {
      const start = Math.floor(rng.next() * 2 ** 32);
      const end = Math.min(0xffffffff, start + Math.floor(rng.next() * 2 ** rng.int(0, 20)));
      const blocks = rangeToCIDRs(start, end);
      let cursor = start;
      for (const b of blocks) {
        assert.equal(b.network, cursor, 'contiguous');
        assert.equal(networkAddress(b.network, b.prefix), b.network, 'aligned');
        cursor += blockSize(b.prefix);
      }
      assert.equal(cursor - 1, end);
      assert.ok(blocks.length <= 62, 'at most 2 blocks per bit');
    }
  });

  test('aggregate merges adjacent and overlapping networks', () => {
    const list = parseCIDRList('192.168.0.0/24, 192.168.1.0/24 192.168.2.0/23\n192.168.1.128/25');
    assert.deepEqual(cidrs(aggregate(list)), ['192.168.0.0/22']);
    assert.deepEqual(cidrs(aggregate(parseCIDRList('10.0.0.0/24 10.0.2.0/24'))), ['10.0.0.0/24', '10.0.2.0/24']);
    assert.deepEqual(aggregate([]), []);
    assert.deepEqual(cidrs(aggregate(parseCIDRList('10.0.0.1 10.0.0.0'))), ['10.0.0.0/31']);
  });

  test('summarize finds the smallest covering block and counts extras', () => {
    const exact = summarize(parseCIDRList('172.16.0.0/24 172.16.1.0/24 172.16.2.0/24 172.16.3.0/24'));
    assert.equal(formatCIDR(exact.network, exact.prefix), '172.16.0.0/22');
    assert.equal(exact.exact, true);
    assert.equal(exact.extra, 0);

    const loose = summarize(parseCIDRList('192.168.0.0/24 192.168.1.0/24 192.168.3.0/24'));
    assert.equal(formatCIDR(loose.network, loose.prefix), '192.168.0.0/22');
    assert.equal(loose.exact, false);
    assert.equal(loose.extra, 256);

    const wide = summarize(parseCIDRList('10.0.0.0/8 11.0.0.0/8'));
    assert.equal(formatCIDR(wide.network, wide.prefix), '10.0.0.0/7');
    const all = summarize(parseCIDRList('0.0.0.0/1 128.0.0.0/1'));
    assert.equal(all.prefix, 0);
    assert.throws(() => summarize([]), AddressError);
  });

  test('summary always contains every input network (random)', () => {
    const rng = createRandom(5);
    for (let i = 0; i < 200; i++) {
      const blocks = Array.from({ length: rng.int(1, 6) }, () => {
        const p = rng.int(8, 32);
        const a = Math.floor(rng.next() * 2 ** 32);
        return { address: a, prefix: p, network: networkAddress(a, p) };
      });
      const s = summarize(blocks);
      for (const b of blocks) {
        assert.ok(inSubnet(b.network, s.network, s.prefix));
        assert.ok(inSubnet(broadcastAddress(b.network, b.prefix), s.network, s.prefix));
      }
      assert.ok(s.covered <= s.size);
    }
  });

  test('parseCIDRList treats bare addresses as /32 and normalises networks', () => {
    const [a, b] = parseCIDRList('10.0.0.7; 10.1.2.3/16');
    assert.equal(a.prefix, 32);
    assert.equal(fmt(b.network), '10.1.0.0');
    assert.deepEqual(parseCIDRList('   '), []);
  });
});
