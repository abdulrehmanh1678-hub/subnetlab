import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { DrillSession, explainSubnet, KIND_LABELS, LEVELS, makeQuestion } from '../src/lib/drills.js';
import { parseIPv4 } from '../src/lib/ipv4.js';
import { createRandom } from '../src/lib/random.js';

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), map };
}

describe('createRandom', () => {
  test('is deterministic per seed and stays in range', () => {
    const a = createRandom(42);
    const b = createRandom(42);
    for (let i = 0; i < 100; i++) assert.equal(a.next(), b.next());
    const r = createRandom(1);
    for (let i = 0; i < 1000; i++) {
      const v = r.int(3, 7);
      assert.ok(v >= 3 && v <= 7 && Number.isInteger(v));
    }
    assert.equal(r.pick(['only']), 'only');
  });
});

describe('makeQuestion', () => {
  const allKinds = Object.keys(KIND_LABELS);

  test('every kind accepts its own answer and rejects a wrong one, for many seeds', () => {
    for (const level of Object.keys(LEVELS)) {
      for (const kind of allKinds) {
        for (let seed = 1; seed <= 40; seed++) {
          const q = makeQuestion(kind, createRandom(seed * 31 + kind.length), level);
          assert.ok(q.prompt.length > 10, `${kind} prompt`);
          assert.ok(Array.isArray(q.explanation) && q.explanation.length > 0, `${kind} explanation`);
          assert.equal(q.check(q.answer).correct, true, `${level}/${kind}/${seed}: "${q.answer}" for "${q.prompt}"`);
          assert.equal(q.check('').correct, false);
          assert.equal(q.title, KIND_LABELS[kind]);
        }
      }
    }
  });

  test('answers are checked leniently but strictly on value', () => {
    const rng = createRandom(5);
    const hosts = makeQuestion('hosts', rng, 'beginner');
    assert.equal(hosts.check(` ${hosts.answer.replace(/,/g, '')} `).correct, true);
    const prefix = makeQuestion('prefix-for-hosts', createRandom(9), 'intermediate');
    assert.equal(prefix.check(prefix.answer.replace('/', '')).correct, true);
    assert.equal(prefix.check('/99').correct, false);
    assert.match(prefix.check('abc').note, /prefix/);
    const yn = makeQuestion('same-subnet', createRandom(3), 'intermediate');
    assert.equal(yn.check(yn.answer === 'Yes' ? 'y' : 'n').correct, true);
    assert.equal(yn.check(yn.answer === 'Yes' ? 'no' : 'yes').correct, false);
    assert.match(yn.check('maybe').note, /yes or no/);
  });

  test('binary answers accept short forms but say so', () => {
    for (let seed = 1; seed < 200; seed++) {
      const q = makeQuestion('dec-to-bin', createRandom(seed), 'beginner');
      const value = parseInt(q.answer, 2);
      if (value < 128) {
        const r = q.check(value.toString(2));
        assert.equal(r.correct, true);
        assert.match(r.note, /8 bits/);
        return;
      }
    }
    assert.fail('no small value found');
  });

  test('IPv6 answers must be the standard short form', () => {
    const q = makeQuestion('ipv6-compress', createRandom(77), 'advanced');
    const expanded = q.prompt.match(/Write (\S+) in/)[1];
    const r = q.check(expanded);
    if (expanded !== q.answer) {
      assert.equal(r.correct, false);
      assert.match(r.note, /standard short form/);
    }
    assert.equal(q.check(q.answer.toUpperCase()).correct, true);
    assert.equal(q.check('2001:db8::dead:beef:1:2:3:4').correct, false);
  });

  test('address answers note bad formatting', () => {
    const q = makeQuestion('network', createRandom(1), 'beginner');
    assert.match(q.check('10.0.0').note, /dotted/);
  });

  test('beginner questions only use beginner prefixes', () => {
    for (let seed = 1; seed < 100; seed++) {
      const q = makeQuestion('network', createRandom(seed), 'beginner');
      const prefix = Number(q.prompt.match(/\/(\d+)/)[1]);
      assert.ok(LEVELS.beginner.prefixes.includes(prefix));
    }
  });

  test('unknown kinds throw', () => {
    assert.throws(() => makeQuestion('nope', createRandom(1)), /Unknown question kind/);
  });
});

describe('explainSubnet', () => {
  test('uses the block-size method on the interesting octet', () => {
    const steps = explainSubnet(parseIPv4('172.16.45.200'), 20);
    assert.match(steps[0], /255\.255\.240\.0/);
    assert.match(steps.join(' '), /third one \(mask value 240\).*blocks of 256 - 240 = 16/);
    assert.match(steps.join(' '), /45 falls in the block 32 to 47/);
    assert.match(steps.join(' '), /Network 172\.16\.32\.0, broadcast 172\.16\.47\.255/);
  });

  test('octet-boundary and edge prefixes', () => {
    assert.match(explainSubnet(parseIPv4('10.20.30.40'), 16).join(' '), /octet boundary/);
    assert.match(explainSubnet(parseIPv4('10.20.30.40'), 0).join(' '), /Every bit is a host bit/);
    const p31 = explainSubnet(parseIPv4('10.0.0.1'), 31);
    assert.ok(!p31.join(' ').includes('Usable hosts run'));
  });
});

describe('DrillSession', () => {
  test('scores streaks, tracks accuracy and finishes', () => {
    const storage = memoryStorage();
    const s = new DrillSession({ level: 'beginner', length: 4, seed: 123, storage });
    assert.equal(s.finished, false);
    const q1 = s.next();
    assert.equal(s.next(), q1, 'next() returns the waiting question');
    assert.equal(s.answer(q1.answer).points, 10);
    const q2 = s.next();
    assert.equal(s.answer(q2.answer).points, 12);
    s.next();
    const miss = s.skip();
    assert.equal(miss.correct, false);
    assert.equal(miss.points, 0);
    assert.equal(s.streak, 0);
    const q4 = s.next();
    s.answer(q4.answer);
    assert.equal(s.next(), null);
    assert.equal(s.finished, true);
    assert.equal(s.score, 32);
    assert.equal(s.bestStreak, 2);
    assert.equal(s.accuracy, 0.75);
    assert.equal(storage.map.get('subnetlab:best:beginner'), '32');

    const sum = s.summary();
    assert.equal(sum.asked, 4);
    assert.equal(sum.correct, 3);
    assert.equal(sum.bestScore, 32);
    assert.equal(sum.weakest.length, 1);
    assert.ok(sum.weakest[0].correct < sum.weakest[0].asked);
  });

  test('streak bonus is capped', () => {
    const s = new DrillSession({ level: 'intermediate', length: 10, seed: 9 });
    const points = [];
    for (let i = 0; i < 10; i++) points.push(s.answer(s.next().answer).points);
    assert.deepEqual(points, [10, 12, 14, 16, 18, 20, 20, 20, 20, 20]);
    assert.equal(s.summary().weakest.length, 0);
  });

  test('keeps the higher best score and survives broken storage', () => {
    const storage = memoryStorage();
    storage.setItem('subnetlab:best:advanced', '1000');
    const s = new DrillSession({ level: 'advanced', length: 1, seed: 4, storage });
    s.answer(s.next().answer);
    assert.equal(storage.map.get('subnetlab:best:advanced'), '1000');
    assert.equal(s.bestScore, 1000);

    const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    const b = new DrillSession({ level: 'beginner', length: 1, seed: 4, storage: broken });
    assert.equal(b.bestScore, 0);
    b.answer(b.next().answer);
    assert.equal(b.saveBest(), false);
  });

  test('can be limited to chosen kinds', () => {
    const s = new DrillSession({ level: 'beginner', length: 20, seed: 2, kinds: ['mask'] });
    for (let i = 0; i < 20; i++) {
      assert.equal(s.next().kind, 'mask');
      s.skip();
    }
  });

  test('guards misuse', () => {
    assert.throws(() => new DrillSession({ level: 'expert' }), /Unknown level/);
    const s = new DrillSession({ level: 'beginner', length: 1, seed: 1 });
    assert.throws(() => s.answer('x'), /No question/);
    assert.equal(s.accuracy, 0);
  });
});
