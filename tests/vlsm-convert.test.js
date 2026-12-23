import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { AddressError, blockSize, formatCIDR, formatIPv4, networkAddress } from '../src/lib/ipv4.js';
import { parseRequests, planVLSM } from '../src/lib/vlsm.js';
import { convertAll, octetBreakdown, parseNumber, MASK_OCTETS } from '../src/lib/convert.js';
import { createRandom } from '../src/lib/random.js';

describe('planVLSM', () => {
  test('classic course example', () => {
    const plan = planVLSM('192.168.0.0/23', [
      { name: 'Sales', hosts: 50 },
      { name: 'Engineering', hosts: 100 },
      { name: 'HR', hosts: 20 },
      { name: 'WAN', hosts: 2 },
    ]);
    const rows = plan.allocations.map((a) => [a.name, formatCIDR(a.network, a.prefix), formatIPv4(a.broadcast), a.spare]);
    assert.deepEqual(rows, [
      ['Engineering', '192.168.0.0/25', '192.168.0.127', 26],
      ['Sales', '192.168.0.128/26', '192.168.0.191', 12],
      ['HR', '192.168.0.192/27', '192.168.0.223', 10],
      ['WAN', '192.168.0.224/30', '192.168.0.227', 0],
    ]);
    assert.equal(plan.used, 228);
    assert.equal(plan.freeAddresses, 512 - 228);
    assert.deepEqual(
      plan.freeBlocks.map((b) => formatCIDR(b.network, b.prefix)),
      ['192.168.0.228/30', '192.168.0.232/29', '192.168.0.240/28', '192.168.1.0/24'],
    );
    assert.equal(plan.requestedHosts, 172);
    assert.ok(Math.abs(plan.efficiency - 172 / 228) < 1e-9);
    assert.equal(plan.warnings.length, 0);
  });

  test('ties keep input order, names default, base is normalised with a warning', () => {
    const plan = planVLSM('10.0.0.77/24', [{ hosts: 10 }, { name: 'B', hosts: 10 }]);
    assert.deepEqual(plan.allocations.map((a) => a.name), ['Subnet 1', 'B']);
    assert.equal(formatIPv4(plan.base), '10.0.0.0');
    assert.equal(plan.warnings.length, 1);
  });

  test('exact fit leaves nothing free', () => {
    const plan = planVLSM('10.0.0.0/24', [{ name: 'a', hosts: 126 }, { name: 'b', hosts: 126 }]);
    assert.equal(plan.freeAddresses, 0);
    assert.deepEqual(plan.freeBlocks, []);
    assert.equal(plan.utilisation, 1);
  });

  test('explains when the block is too small and rejects bad rows', () => {
    assert.throws(() => planVLSM('10.0.0.0/25', [{ name: 'a', hosts: 100 }, { name: 'b', hosts: 30 }]), /need 160 addresses.*only 128/);
    assert.throws(() => planVLSM('10.0.0.0/24', []), AddressError);
    assert.throws(() => planVLSM('10.0.0.0/24', [{ name: 'x', hosts: 0 }]), /"x" needs a whole number/);
    assert.throws(() => planVLSM('10.0.0.0/24', [{ name: 'x', hosts: 2.5 }]), AddressError);
  });

  test('random plans never overlap and stay aligned and inside the block', () => {
    const rng = createRandom(8);
    for (let i = 0; i < 300; i++) {
      const prefix = rng.int(16, 26);
      const requests = Array.from({ length: rng.int(1, 8) }, (_, k) => ({ name: `n${k}`, hosts: rng.int(1, 2 ** (30 - prefix)) }));
      let plan;
      try {
        plan = planVLSM(`172.20.0.0/${prefix}`, requests);
      } catch (e) {
        assert.match(e.message, /need .* addresses/);
        continue;
      }
      let cursor = plan.base;
      for (const a of plan.allocations) {
        assert.equal(a.network, cursor);
        assert.equal(networkAddress(a.network, a.prefix), a.network);
        assert.ok(a.usable >= a.requested);
        cursor += blockSize(a.prefix);
      }
      assert.ok(cursor <= plan.base + plan.size);
      const free = plan.freeBlocks.reduce((s, b) => s + blockSize(b.prefix), 0);
      assert.equal(free + plan.used, plan.size);
    }
  });
});

describe('parseRequests', () => {
  test('reads several separators', () => {
    assert.deepEqual(parseRequests('Sales 50\nHR, 20\n  Guest Wi-Fi: 60 hosts\n\n25\nLab=4'), [
      { name: 'Sales', hosts: 50 },
      { name: 'HR', hosts: 20 },
      { name: 'Guest Wi-Fi', hosts: 60 },
      { name: '', hosts: 25 },
      { name: 'Lab', hosts: 4 },
    ]);
    assert.throws(() => parseRequests('just words'), /Could not read/);
  });
});

describe('convert', () => {
  test('parses every base, with prefixes and separators', () => {
    assert.equal(parseNumber('192'), 192n);
    assert.equal(parseNumber('1100 0000', 2), 192n);
    assert.equal(parseNumber('0b1010', 2), 10n);
    assert.equal(parseNumber('0xC0', 16), 192n);
    assert.equal(parseNumber('ff', 16), 255n);
    assert.equal(parseNumber('ffffffffffffffffffff', 16), 2n ** 80n - 1n);
    assert.throws(() => parseNumber('102', 2), /binary/);
    assert.throws(() => parseNumber('xyz', 16), /hex/);
    assert.throws(() => parseNumber('', 10), /decimal/);
    assert.throws(() => parseNumber('1', 8), /not supported/);
  });

  test('convertAll groups binary by bytes', () => {
    assert.deepEqual(convertAll(192n), { decimal: '192', binary: '11000000', hex: '0xC0', bits: 8 });
    assert.deepEqual(convertAll(256n), { decimal: '256', binary: '00000001 00000000', hex: '0x100', bits: 9 });
    assert.deepEqual(convertAll(0n), { decimal: '0', binary: '00000000', hex: '0x0', bits: 1 });
    assert.throws(() => convertAll(-1n), AddressError);
  });

  test('octetBreakdown', () => {
    assert.deepEqual(octetBreakdown(200), { octet: 200, bits: [1, 1, 0, 0, 1, 0, 0, 0], sum: '128 + 64 + 8 = 200' });
    assert.equal(octetBreakdown(0).sum, '0 = 0');
    assert.throws(() => octetBreakdown(256), AddressError);
    assert.deepEqual(MASK_OCTETS, [0, 128, 192, 224, 240, 248, 252, 254, 255]);
  });
});
