import {
  formatCIDR,
  formatIPv4,
  octets,
  parseCIDR,
  splitNetwork,
  subnetInfo,
  toBinary,
} from '../lib/ipv4.js';
import { clear, errorBox, facts, table } from './dom.js';

const n = (x) => x.toLocaleString('en-US');

/** Bits coloured by network part / host part, octet by octet. */
export function bitRow(h, value, prefix) {
  const bits = octets(value).map((o) => toBinary(o, 8));
  const out = [];
  bits.forEach((octet, i) => {
    if (i) out.push(h('span', { class: 'dot', text: '.' }));
    octet.split('').forEach((bit, j) => {
      const index = i * 8 + j;
      out.push(h('span', { class: index < prefix ? 'bit net' : 'bit host', text: bit }));
    });
  });
  return h('code', { class: 'bits' }, out);
}

export function renderIPv4(root, ctx) {
  const { h } = ctx;
  const input = h('input', {
    id: 'ipv4-input',
    type: 'text',
    value: ctx.params.get('q') || '192.168.10.77/26',
    autocomplete: 'off',
    spellcheck: 'false',
    'aria-describedby': 'ipv4-help',
  });
  const splitSelect = h('select', { id: 'ipv4-split', 'aria-label': 'Split into subnets of size' });
  const out = h('div', { class: 'results', 'aria-live': 'polite' });

  const update = () => {
    clear(out);
    let parsed;
    try {
      parsed = parseCIDR(input.value);
    } catch (e) {
      out.append(errorBox(h, e.message));
      return;
    }
    ctx.setParams({ q: input.value.trim() });
    const info = subnetInfo(parsed.address, parsed.prefix);
    const notes = [];
    if (parsed.assumed) notes.push(`No prefix given, so the old class ${info.addressClass} default /${parsed.prefix} is used.`);
    if (info.isNetworkAddress && info.prefix < 31) notes.push('This is the network address itself, not a host.');
    if (info.isBroadcastAddress) notes.push('This is the broadcast address of its subnet, not a host.');
    if (info.prefix === 31) notes.push('/31 follows RFC 3021: both addresses are usable on a point-to-point link.');

    out.append(
      notes.length ? h('ul', { class: 'notes' }, notes.map((t) => h('li', { text: t }))) : null,
      h(
        'section',
        { class: 'card' },
        h('h3', { text: formatCIDR(info.network, info.prefix) }),
        facts(h, [
          ['Address', formatIPv4(info.address)],
          ['Network', formatIPv4(info.network)],
          ['Broadcast', info.prefix >= 31 ? 'none' : formatIPv4(info.broadcast)],
          ['Subnet mask', formatIPv4(info.mask), `/${info.prefix}`],
          ['Wildcard mask', formatIPv4(info.wildcard)],
          ['First usable host', formatIPv4(info.firstHost)],
          ['Last usable host', formatIPv4(info.lastHost)],
          ['Total addresses', n(info.total), `(2^${info.hostBits})`],
          ['Usable hosts', n(info.usable)],
          ['Class', info.addressClass],
          ['Type', info.type.label, info.type.rfc ? `(${info.type.rfc})` : null],
          ['Hex / decimal', `${info.hex} / ${info.decimal}`],
          ['Reverse DNS', info.reverse],
        ]),
      ),
      h(
        'section',
        { class: 'card' },
        h('h3', { text: 'In binary' }),
        h('p', { class: 'muted legend' }, h('span', { class: 'bit net', text: 'network bits' }), ' ', h('span', { class: 'bit host', text: 'host bits' })),
        h(
          'div',
          { class: 'bit-table' },
          [
            ['Address', info.address],
            ['Mask', info.mask],
            ['Network', info.network],
            ['Broadcast', info.broadcast],
          ].map(([label, value]) => h('div', { class: 'bit-line' }, h('span', { class: 'bit-label', text: label }), bitRow(h, value, info.prefix))),
        ),
        h('p', { class: 'muted', text: 'Network = address AND mask. Broadcast = network with every host bit set to 1.' }),
      ),
    );

    // Subnetting: split into smaller equal blocks.
    const current = splitSelect.value ? Number(splitSelect.value) : null;
    clear(splitSelect);
    splitSelect.append(h('option', { value: '', text: 'Do not split' }));
    for (let p = info.prefix + 1; p <= Math.min(32, info.prefix + 10); p++) {
      splitSelect.append(h('option', { value: p, text: `/${p}: ${n(2 ** (p - info.prefix))} subnets of ${n(2 ** (32 - p))}`, selected: p === current }));
    }
    if (current && current > info.prefix && current <= Math.min(32, info.prefix + 10)) {
      const split = splitNetwork(info.network, info.prefix, current, { limit: 256 });
      out.append(
        h(
          'section',
          { class: 'card' },
          h('h3', { text: `${n(split.count)} subnets of /${current}` }),
          table(
            h,
            ['#', 'Network', 'Usable range', 'Broadcast', 'Hosts'],
            split.subnets.map((s) => [
              String(s.index + 1),
              formatCIDR(s.network, s.prefix),
              `${formatIPv4(s.firstHost)} - ${formatIPv4(s.lastHost)}`,
              s.prefix >= 31 ? 'none' : formatIPv4(s.broadcast),
              n(s.usable),
            ]),
          ),
          split.truncated ? h('p', { class: 'muted', text: `Showing the first ${split.subnets.length}.` }) : null,
        ),
      );
    }
  };

  input.addEventListener('input', ctx.debounce(update));
  splitSelect.addEventListener('change', update);

  root.append(
    h('h2', { text: 'IPv4 subnet calculator' }),
    h(
      'div',
      { class: 'form-row' },
      h('label', { for: 'ipv4-input', text: 'Address with prefix or mask' }),
      input,
      h('p', { id: 'ipv4-help', class: 'muted', text: 'Try 10.0.5.9/13, 172.16.45.200 255.255.240.0 or 192.168.1.1' }),
      h('label', { for: 'ipv4-split', text: 'Split into equal subnets' }),
      splitSelect,
    ),
    out,
  );
  update();
  return { update, input, splitSelect, out };
}
