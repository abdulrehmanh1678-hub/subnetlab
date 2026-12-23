import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mount } from './helpers/dom.js';
import { parseHash, TOOLS } from '../src/main.js';
import { planToCSV } from '../src/ui/vlsmView.js';
import { planVLSM } from '../src/lib/vlsm.js';
import { bigCount } from '../src/ui/ipv6View.js';

describe('app shell', () => {
  test('renders every tab and routes by hash', async () => {
    const ui = mount('#ipv4');
    assert.deepEqual(ui.$$('#tabs a').map((a) => a.textContent), TOOLS.map((t) => t.label));
    assert.equal(ui.$('#tab-ipv4').getAttribute('aria-selected'), 'true');
    for (const t of TOOLS) {
      await ui.go(`#${t.id}`);
      assert.equal(ui.$(`#tab-${t.id}`).classList.contains('active'), true, t.id);
      assert.ok(ui.$('#app h2').textContent.length > 3);
      assert.match(ui.window.document.title, /SubnetLab/);
    }
  });

  test('unknown hashes fall back to the IPv4 calculator', () => {
    assert.equal(parseHash('#nothing').tool, 'ipv4');
    assert.equal(parseHash('').tool, 'ipv4');
    assert.equal(parseHash('#vlsm?base=10.0.0.0%2F24').params.get('base'), '10.0.0.0/24');
  });

  test('theme toggle flips and remembers the theme', () => {
    const ui = mount();
    const before = ui.window.document.documentElement.dataset.theme;
    ui.$('#theme-toggle').click();
    const after = ui.window.document.documentElement.dataset.theme;
    assert.notEqual(before, after);
    assert.equal(ui.storage.map.get('subnetlab:theme'), after);
    assert.equal(ui.$('#theme-toggle').getAttribute('aria-pressed'), String(after === 'dark'));
  });
});

describe('IPv4 calculator', () => {
  test('shows the default example and its binary', () => {
    const ui = mount('#ipv4');
    assert.match(ui.text(), /192\.168\.10\.64\/26/);
    assert.match(ui.text(), /192\.168\.10\.127/);
    assert.equal(ui.$$('.bit-line').length, 4);
    assert.equal(ui.$$('.bit-line')[0].querySelectorAll('.bit.net').length, 26);
  });

  test('updates live, shows errors as text and updates the link', async () => {
    const ui = mount('#ipv4');
    await ui.type('#ipv4-input', '10.1.2.3/255.255.0.0');
    assert.match(ui.text(), /10\.1\.0\.0\/16/);
    assert.match(ui.text(), /65,534/);
    assert.match(ui.window.location.hash, /^#ipv4\?q=10\.1\.2\.3/);

    await ui.type('#ipv4-input', '<img src=x onerror=alert(1)>/24');
    assert.ok(ui.$('.error'));
    assert.equal(ui.$$('#app img').length, 0, 'input is never parsed as HTML');
  });

  test('notes assumed prefixes and special addresses', async () => {
    const ui = mount('#ipv4');
    await ui.type('#ipv4-input', '172.16.0.0');
    assert.match(ui.text(), /class B default \/16/);
    assert.match(ui.text(), /network address itself/);
    await ui.type('#ipv4-input', '10.0.0.0/31');
    assert.match(ui.text(), /RFC 3021/);
  });

  test('splits into equal subnets', async () => {
    const ui = mount('#ipv4');
    await ui.type('#ipv4-input', '192.168.1.0/24');
    ui.change('#ipv4-split', '26');
    assert.match(ui.text(), /4 subnets of \/26/);
    assert.equal(ui.$$('#app tbody tr').length, 4);
    assert.match(ui.text(), /192\.168\.1\.193 - 192\.168\.1\.254/);
  });

  test('reads its address from the link', () => {
    const ui = mount('#ipv4?q=8.8.8.8%2F32');
    assert.match(ui.text(), /Public/);
  });
});

describe('VLSM planner', () => {
  test('plans the sample and reacts to edits', async () => {
    const ui = mount('#vlsm');
    assert.match(ui.text(), /Plan for 192\.168\.0\.0\/23/);
    assert.equal(ui.$$('#app tbody tr').length, 6);
    await ui.type('#vlsm-rows', 'Big 1000');
    assert.ok(ui.$('.error'));
    assert.match(ui.text(), /need 1,024 addresses/);
    await ui.type('#vlsm-base', '10.0.0.0/20');
    assert.match(ui.text(), /10\.0\.0\.0\/22/);
  });

  test('CSV export quotes awkward names', () => {
    const csv = planToCSV(planVLSM('10.0.0.0/24', [{ name: 'Sales, "east"', hosts: 10 }]));
    const lines = csv.trim().split('\n');
    assert.equal(lines.length, 2);
    assert.match(lines[0], /^Name,Hosts needed,Network/);
    assert.equal(lines[1], '"Sales, ""east""",10,10.0.0.0/28,255.255.255.240,10.0.0.1,10.0.0.14,10.0.0.15,14,4');
  });
});

describe('IPv6 calculator', () => {
  test('shows a /64 and an EUI-64 address', async () => {
    const ui = mount('#ipv6');
    assert.match(ui.text(), /2001:db8:acad:10::\/64/);
    assert.match(ui.text(), /2001:db8:acad:10:21a:2bff:fe3c:4d5e/);
    await ui.type('#ipv6-input', '2001:db8:acad::/48');
    assert.match(ui.text(), /65,536/);
    ui.change('#ipv6-split', '52');
    assert.match(ui.text(), /2001:db8:acad:f000::\/52/);
    assert.match(ui.text(), /Using fe80::\/64/);
    await ui.type('#eui-mac', 'nope');
    assert.ok(ui.$$('.error').length >= 1);
    await ui.type('#ipv6-input', '1::2::3');
    assert.match(ui.text(), /only once/);
  });

  test('bigCount stays readable', () => {
    assert.equal(bigCount(65536n, 16), '65,536');
    assert.match(bigCount(2n ** 64n, 64), /^2\^64 \(about 1\.84 x 10\^19\)$/);
  });
});

describe('converter and supernetting', () => {
  test('converts numbers and breaks down an address', async () => {
    const ui = mount('#convert');
    assert.match(ui.text(), /11000000/);
    ui.change('#conv-base', '16');
    await ui.type('#conv-number', 'ff');
    assert.match(ui.text(), /255/);
    await ui.type('#conv-addr', '10.0.0.1');
    assert.match(ui.text(), /167772161/);
    await ui.type('#conv-addr', '10.0.0');
    assert.ok(ui.$('.error'));
  });

  test('summarises, splits ranges and checks membership', async () => {
    const ui = mount('#summarize');
    assert.match(ui.text(), /172\.16\.0\.0\/22/);
    assert.match(ui.text(), /exactly the networks given/);
    await ui.type('#sum-list', '192.168.0.0/24\n192.168.3.0/24');
    assert.match(ui.text(), /512 extra addresses/);
    assert.match(ui.text(), /8 blocks: 10\.0\.0\.5\/32/);
    assert.match(ui.text(), /Yes, 192\.168\.6\.200 is inside/);
    await ui.type('#contains-addr', '192.168.8.1');
    assert.match(ui.text(), /No, 192\.168\.8\.1 is outside/);
    await ui.type('#range-end', '1.1.1.1');
    assert.match(ui.text(), /must not be after/);
  });
});

describe('drills', () => {
  test('a full run: answer, get feedback, finish and save the best score', async () => {
    const ui = mount('#drills');
    ui.change('#drill-length', '5');
    ui.$('#drill-start').click();
    const view = ui.app.current.view;
    for (let i = 0; i < 5; i++) {
      const q = view.session.current;
      assert.equal(ui.$('#drill-prompt').textContent, q.prompt);
      ui.$('#drill-answer').value = i === 2 ? 'definitely wrong' : q.answer;
      ui.$('#drill-form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
      const fb = ui.$('#drill-feedback');
      assert.ok(fb.classList.contains(i === 2 ? 'wrong' : 'right'));
      assert.ok(fb.querySelectorAll('.steps li').length > 0, 'shows the working');
      ui.$('#drill-next').click();
    }
    assert.match(ui.text('#drill-summary'), /4 of 5 right \(80%\)/);
    assert.match(ui.text('#drill-summary'), /Worth another look/);
    assert.ok(Number(ui.storage.map.get('subnetlab:best:beginner')) > 0);
    assert.match(ui.text('#drill-best'), /Best score at this level/);
  });

  test('empty answers are not submitted, and skip shows the answer', () => {
    const ui = mount('#drills');
    ui.$('#drill-start').click();
    ui.$('#drill-form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
    assert.ok(ui.$('#drill-form'), 'still on the question');
    ui.$('#drill-skip').click();
    assert.match(ui.text('#drill-feedback'), /Skipped\. The answer is/);
  });
});

describe('no stray text', () => {
  test('no tool ever renders the word "null" or "undefined"', async () => {
    for (const t of TOOLS) {
      const ui = mount(`#${t.id}`);
      assert.doesNotMatch(ui.text(), /\bnull\b|\bundefined\b/, t.id);
    }
    const ui = mount('#ipv6');
    await ui.type('#ipv6-input', '::1');
    assert.doesNotMatch(ui.text(), /\bnull\b|\bundefined\b/);
  });
});
