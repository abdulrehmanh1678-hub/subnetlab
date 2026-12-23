import { formatCIDR, formatIPv4 } from '../lib/ipv4.js';
import { parseRequests, planVLSM } from '../lib/vlsm.js';
import { clear, downloadText, errorBox, facts, table } from './dom.js';

const n = (x) => x.toLocaleString('en-US');
const pct = (x) => `${(x * 100).toFixed(1)}%`;

export const SAMPLE_REQUESTS = 'Sales 50\nEngineering 100\nHR 20\nGuest Wi-Fi 60\nServers 12\nWAN link 2';

export function planToCSV(plan) {
  const rows = [['Name', 'Hosts needed', 'Network', 'Mask', 'First host', 'Last host', 'Broadcast', 'Usable', 'Spare']];
  for (const a of plan.allocations) {
    rows.push([a.name, a.requested, formatCIDR(a.network, a.prefix), formatIPv4(a.mask), formatIPv4(a.firstHost), formatIPv4(a.lastHost), formatIPv4(a.broadcast), a.usable, a.spare]);
  }
  return rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(',')).join('\n') + '\n';
}

export function renderVLSM(root, ctx) {
  const { h } = ctx;
  const base = h('input', { id: 'vlsm-base', type: 'text', value: ctx.params.get('base') || '192.168.0.0/23', autocomplete: 'off', spellcheck: 'false' });
  const rows = h('textarea', { id: 'vlsm-rows', rows: 7, spellcheck: 'false' });
  rows.value = ctx.params.get('rows') || SAMPLE_REQUESTS;
  const out = h('div', { class: 'results', 'aria-live': 'polite' });
  let lastPlan = null;

  const update = () => {
    clear(out);
    lastPlan = null;
    let plan;
    try {
      plan = planVLSM(base.value, parseRequests(rows.value));
    } catch (e) {
      out.append(errorBox(h, e.message));
      return;
    }
    lastPlan = plan;
    ctx.setParams({ base: base.value.trim(), rows: rows.value.trim() });
    out.append(
      plan.warnings.length ? h('ul', { class: 'notes' }, plan.warnings.map((w) => h('li', { text: w }))) : null,
      h(
        'section',
        { class: 'card' },
        h('h3', { text: `Plan for ${formatCIDR(plan.base, plan.prefix)}` }),
        h(
          'div',
          { class: 'meter', role: 'img', 'aria-label': `${pct(plan.utilisation)} of the block allocated` },
          plan.allocations.map((a) => h('span', { class: 'meter-seg', style: `width:${(a.size / plan.size) * 100}%`, title: `${a.name}: ${formatCIDR(a.network, a.prefix)}` })),
        ),
        facts(h, [
          ['Addresses in block', n(plan.size)],
          ['Allocated', n(plan.used), pct(plan.utilisation)],
          ['Hosts requested', n(plan.requestedHosts), `${pct(plan.efficiency)} of allocated addresses`],
          ['Still free', n(plan.freeAddresses)],
        ]),
        table(
          h,
          ['Subnet', 'Needs', 'Network', 'Mask', 'Usable range', 'Broadcast', 'Spare'],
          plan.allocations.map((a) => [
            a.name,
            n(a.requested),
            formatCIDR(a.network, a.prefix),
            formatIPv4(a.mask),
            `${formatIPv4(a.firstHost)} - ${formatIPv4(a.lastHost)}`,
            formatIPv4(a.broadcast),
            n(a.spare),
          ]),
        ),
        plan.freeBlocks.length
          ? h('p', {}, h('strong', { text: 'Free for later: ' }), plan.freeBlocks.map((b) => formatCIDR(b.network, b.prefix)).join(', '))
          : h('p', { class: 'muted', text: 'The block is fully used.' }),
        h('button', { type: 'button', class: 'secondary', id: 'vlsm-csv', onclick: () => lastPlan && downloadText(ctx.doc, 'vlsm-plan.csv', planToCSV(lastPlan)) }, 'Download CSV'),
      ),
      h(
        'details',
        { class: 'card' },
        h('summary', { text: 'How VLSM works' }),
        h(
          'ol',
          {},
          h('li', { text: 'Sort the subnets from most hosts to fewest.' }),
          h('li', { text: 'For each one, pick the smallest block where 2^h - 2 covers the hosts.' }),
          h('li', { text: 'Place blocks one after another. Big blocks first keeps every block on a boundary of its own size.' }),
          h('li', { text: 'Whatever is left over can be summarised as free blocks for later growth.' }),
        ),
      ),
    );
  };

  base.addEventListener('input', ctx.debounce(update));
  rows.addEventListener('input', ctx.debounce(update));

  root.append(
    h('h2', { text: 'VLSM planner' }),
    h(
      'div',
      { class: 'form-row' },
      h('label', { for: 'vlsm-base', text: 'Address block to divide' }),
      base,
      h('label', { for: 'vlsm-rows', text: 'Subnets, one per line: name and hosts needed' }),
      rows,
    ),
    out,
  );
  update();
  return { update, base, rows, out };
}
