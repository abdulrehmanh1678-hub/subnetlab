import { aggregate, formatCIDR, formatIPv4, inSubnet, parseCIDR, parseCIDRList, parseIPv4, rangeToCIDRs, summarize } from '../lib/ipv4.js';
import { clear, errorBox, facts } from './dom.js';

const n = (x) => x.toLocaleString('en-US');

export function renderSummarize(root, ctx) {
  const { h } = ctx;
  const list = h('textarea', { id: 'sum-list', rows: 5, spellcheck: 'false' });
  list.value = ctx.params.get('list') || '172.16.0.0/24\n172.16.1.0/24\n172.16.2.0/24\n172.16.3.0/24';
  const sumOut = h('div', { 'aria-live': 'polite' });
  const start = h('input', { id: 'range-start', type: 'text', value: '10.0.0.5', autocomplete: 'off', spellcheck: 'false' });
  const end = h('input', { id: 'range-end', type: 'text', value: '10.0.0.70', autocomplete: 'off', spellcheck: 'false' });
  const rangeOut = h('div', { 'aria-live': 'polite' });
  const cNet = h('input', { id: 'contains-net', type: 'text', value: '192.168.4.0/22', autocomplete: 'off', spellcheck: 'false' });
  const cAddr = h('input', { id: 'contains-addr', type: 'text', value: '192.168.6.200', autocomplete: 'off', spellcheck: 'false' });
  const cOut = h('div', { 'aria-live': 'polite' });

  const updateSum = () => {
    clear(sumOut);
    try {
      const blocks = parseCIDRList(list.value);
      if (!blocks.length) throw new Error('Add at least one network, one per line');
      ctx.setParams({ list: list.value.trim() });
      const s = summarize(blocks);
      const agg = aggregate(blocks);
      sumOut.append(
        facts(h, [
          ['Summary route', formatCIDR(s.network, s.prefix)],
          ['Covers', `${n(s.size)} addresses`, s.exact ? '(exactly the networks given)' : `(${n(s.extra)} extra addresses not in your list)`],
          ['Exact aggregate', agg.map((b) => formatCIDR(b.network, b.prefix)).join(', ')],
        ]),
        h('p', {
          class: 'muted',
          text: s.exact
            ? 'One route can advertise all of these networks with nothing extra.'
            : 'The summary route also covers addresses you did not list. Advertise the exact aggregate if that matters.',
        }),
      );
    } catch (e) {
      sumOut.append(errorBox(h, e.message));
    }
  };

  const updateRange = () => {
    clear(rangeOut);
    try {
      const blocks = rangeToCIDRs(parseIPv4(start.value), parseIPv4(end.value));
      rangeOut.append(h('p', {}, h('strong', { text: `${blocks.length} block${blocks.length === 1 ? '' : 's'}: ` }), blocks.map((b) => formatCIDR(b.network, b.prefix)).join(', ')));
    } catch (e) {
      rangeOut.append(errorBox(h, e.message));
    }
  };

  const updateContains = () => {
    clear(cOut);
    try {
      const { address, prefix } = parseCIDR(cNet.value);
      const a = parseIPv4(cAddr.value);
      const yes = inSubnet(a, address, prefix);
      cOut.append(h('p', { class: yes ? 'ok' : 'bad', text: yes ? `Yes, ${formatIPv4(a)} is inside ${cNet.value.trim()}.` : `No, ${formatIPv4(a)} is outside ${cNet.value.trim()}.` }));
    } catch (e) {
      cOut.append(errorBox(h, e.message));
    }
  };

  list.addEventListener('input', ctx.debounce(updateSum));
  for (const el of [start, end]) el.addEventListener('input', ctx.debounce(updateRange));
  for (const el of [cNet, cAddr]) el.addEventListener('input', ctx.debounce(updateContains));

  root.append(
    h('h2', { text: 'Supernetting and ranges' }),
    h(
      'section',
      { class: 'card' },
      h('h3', { text: 'Summarise routes' }),
      h('div', { class: 'form-row' }, h('label', { for: 'sum-list', text: 'Networks, one per line' }), list),
      sumOut,
    ),
    h(
      'section',
      { class: 'card' },
      h('h3', { text: 'Range to CIDR blocks' }),
      h('div', { class: 'form-row two' }, h('label', { for: 'range-start', text: 'First address' }), start, h('label', { for: 'range-end', text: 'Last address' }), end),
      rangeOut,
    ),
    h(
      'section',
      { class: 'card' },
      h('h3', { text: 'Is this address inside that network?' }),
      h('div', { class: 'form-row two' }, h('label', { for: 'contains-net', text: 'Network' }), cNet, h('label', { for: 'contains-addr', text: 'Address' }), cAddr),
      cOut,
    ),
  );
  updateSum();
  updateRange();
  updateContains();
  return { updateSum, updateRange, updateContains, list, sumOut, start, end, rangeOut, cNet, cAddr, cOut };
}
