import { eui64, ipv6Info, parseIPv6CIDR, splitIPv6 } from '../lib/ipv6.js';
import { clear, errorBox, facts, table } from './dom.js';

/** Format big counts readably: exact below a trillion, as a power of two above. */
export function bigCount(value, power) {
  if (value < 10n ** 12n) return value.toLocaleString('en-US');
  return `2^${power} (about ${Number(value).toExponential(2).replace('e+', ' x 10^')})`;
}

export function renderIPv6(root, ctx) {
  const { h } = ctx;
  const input = h('input', { id: 'ipv6-input', type: 'text', value: ctx.params.get('q') || '2001:db8:acad:10::25/64', autocomplete: 'off', spellcheck: 'false' });
  const splitSelect = h('select', { id: 'ipv6-split', 'aria-label': 'Split into subnets of size' });
  const out = h('div', { class: 'results', 'aria-live': 'polite' });
  const mac = h('input', { id: 'eui-mac', type: 'text', value: '00:1a:2b:3c:4d:5e', autocomplete: 'off', spellcheck: 'false' });
  const euiOut = h('div', { 'aria-live': 'polite' });

  const update = () => {
    clear(out);
    let parsed;
    try {
      parsed = parseIPv6CIDR(input.value);
    } catch (e) {
      out.append(errorBox(h, e.message));
      return;
    }
    ctx.setParams({ q: input.value.trim() });
    const info = ipv6Info(parsed.address, parsed.prefix);
    out.append(
      parsed.assumed ? h('ul', { class: 'notes' }, h('li', { text: 'No prefix given, so /128 (a single address) is used.' })) : null,
      h(
        'section',
        { class: 'card' },
        h('h3', { text: `${info.networkCompressed}/${info.prefix}` }),
        facts(h, [
          ['Short form', info.compressed],
          ['Full form', info.expanded],
          ['Network', `${info.networkCompressed}/${info.prefix}`],
          ['Last address', info.lastCompressed],
          ['Addresses', bigCount(info.total, 128 - info.prefix)],
          info.prefix <= 64 ? ['/64 subnets inside', bigCount(info.subnets64, 64 - info.prefix)] : null,
          ['Type', info.type, info.scope ? `(${info.scope} scope)` : null],
          info.embeddedIPv4 ? ['Embedded IPv4', info.embeddedIPv4] : null,
          ['Interface ID', info.interfaceId],
          ['Reverse DNS', info.reverse],
        ]),
        h('p', { class: 'muted', text: 'A /64 is the standard size for one LAN: the first 64 bits are the network, the last 64 the interface ID.' }),
      ),
    );

    const current = splitSelect.value ? Number(splitSelect.value) : null;
    clear(splitSelect);
    splitSelect.append(h('option', { value: '', text: 'Do not split' }));
    const choices = [...new Set([4, 8, 12, 16].map((d) => info.prefix + d).concat([48, 56, 64]).filter((p) => p > info.prefix && p <= 128))].sort((a, b) => a - b);
    for (const p of choices) splitSelect.append(h('option', { value: p, text: `/${p}`, selected: p === current }));
    if (current && choices.includes(current)) {
      const split = splitIPv6(info.network, info.prefix, current, { limit: 64 });
      out.append(
        h(
          'section',
          { class: 'card' },
          h('h3', { text: `${bigCount(split.count, current - info.prefix)} subnets of /${current}` }),
          table(h, ['#', 'Subnet'], split.subnets.map((s) => [String(s.index + 1), s.text])),
          split.truncated ? h('p', { class: 'muted', text: `Showing the first ${split.subnets.length}.` }) : null,
        ),
      );
    }
  };

  const updateEui = () => {
    clear(euiOut);
    try {
      const parsed = parseIPv6CIDR(input.value);
      const prefix = parsed.prefix === 64 ? input.value.trim() : 'fe80::/64';
      const r = eui64(mac.value, prefix);
      euiOut.append(
        facts(h, [
          ['Interface ID', r.interfaceId],
          ['Address', r.compressed],
          ['First byte', `${r.flippedByte.before.toString(2).padStart(8, '0')} becomes ${r.flippedByte.after.toString(2).padStart(8, '0')}`, '(7th bit flipped)'],
        ]),
        parsed.prefix === 64 ? null : h('p', { class: 'muted', text: 'Using fe80::/64 because the address above is not a /64.' }),
      );
    } catch (e) {
      euiOut.append(errorBox(h, e.message));
    }
  };

  input.addEventListener('input', ctx.debounce(() => (update(), updateEui())));
  splitSelect.addEventListener('change', update);
  mac.addEventListener('input', ctx.debounce(updateEui));

  root.append(
    h('h2', { text: 'IPv6 calculator' }),
    h('div', { class: 'form-row' }, h('label', { for: 'ipv6-input', text: 'IPv6 address with prefix' }), input, h('label', { for: 'ipv6-split', text: 'Split into subnets' }), splitSelect),
    out,
    h(
      'section',
      { class: 'card' },
      h('h3', { text: 'SLAAC: modified EUI-64 from a MAC address' }),
      h('div', { class: 'form-row' }, h('label', { for: 'eui-mac', text: 'MAC address' }), mac),
      euiOut,
    ),
  );
  update();
  updateEui();
  return { update, input, out, mac, euiOut, splitSelect };
}
