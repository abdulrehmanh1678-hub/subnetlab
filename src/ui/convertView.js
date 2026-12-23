import { convertAll, octetBreakdown, parseNumber, PLACE_VALUES } from '../lib/convert.js';
import { formatIPv4, octets, parseIPv4, prefixToMask, usableHosts, wildcardForPrefix } from '../lib/ipv4.js';
import { clear, errorBox, facts, table } from './dom.js';

export function renderConvert(root, ctx) {
  const { h } = ctx;
  const number = h('input', { id: 'conv-number', type: 'text', value: '192', autocomplete: 'off', spellcheck: 'false' });
  const base = h(
    'select',
    { id: 'conv-base' },
    h('option', { value: '10', text: 'Decimal' }),
    h('option', { value: '2', text: 'Binary' }),
    h('option', { value: '16', text: 'Hex' }),
  );
  const numOut = h('div', { 'aria-live': 'polite' });
  const addr = h('input', { id: 'conv-addr', type: 'text', value: '172.16.45.200', autocomplete: 'off', spellcheck: 'false' });
  const addrOut = h('div', { 'aria-live': 'polite' });

  const updateNumber = () => {
    clear(numOut);
    try {
      const v = convertAll(parseNumber(number.value, Number(base.value)));
      numOut.append(facts(h, [['Decimal', v.decimal], ['Binary', v.binary], ['Hex', v.hex], ['Bits needed', String(v.bits)]]));
    } catch (e) {
      numOut.append(errorBox(h, e.message));
    }
  };

  const updateAddr = () => {
    clear(addrOut);
    let value;
    try {
      value = parseIPv4(addr.value);
    } catch (e) {
      addrOut.append(errorBox(h, e.message));
      return;
    }
    const rows = octets(value).map((o, i) => {
      const b = octetBreakdown(o);
      return [`Octet ${i + 1}`, String(o), ...b.bits.map(String), b.sum];
    });
    addrOut.append(
      table(h, ['', 'Value', ...PLACE_VALUES.map(String), 'Sum'], rows),
      facts(h, [['As one 32-bit number', String(value)], ['Hex', '0x' + value.toString(16).toUpperCase().padStart(8, '0')]]),
    );
  };

  number.addEventListener('input', ctx.debounce(updateNumber));
  base.addEventListener('change', updateNumber);
  addr.addEventListener('input', ctx.debounce(updateAddr));

  const cheat = [];
  for (let p = 8; p <= 32; p++) {
    cheat.push([`/${p}`, formatIPv4(prefixToMask(p)), formatIPv4(wildcardForPrefix(p)), usableHosts(p).toLocaleString('en-US')]);
  }

  root.append(
    h('h2', { text: 'Binary and hex' }),
    h(
      'section',
      { class: 'card' },
      h('h3', { text: 'Convert a number' }),
      h('div', { class: 'form-row' }, h('label', { for: 'conv-number', text: 'Number' }), number, h('label', { for: 'conv-base', text: 'Written in' }), base),
      numOut,
    ),
    h(
      'section',
      { class: 'card' },
      h('h3', { text: 'An address, bit by bit' }),
      h('div', { class: 'form-row' }, h('label', { for: 'conv-addr', text: 'IPv4 address' }), addr),
      addrOut,
    ),
    h(
      'details',
      { class: 'card' },
      h('summary', { text: 'Mask cheat sheet (/8 to /32)' }),
      table(h, ['Prefix', 'Mask', 'Wildcard', 'Usable hosts'], cheat, { caption: '/31 and /32 follow RFC 3021' }),
    ),
  );
  updateNumber();
  updateAddr();
  return { updateNumber, updateAddr, number, base, numOut, addr, addrOut };
}
