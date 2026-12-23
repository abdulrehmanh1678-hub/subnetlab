// App shell: tabs, hash routing (#tool?param=value) and theme.
import { renderConvert } from './ui/convertView.js';
import { debounce, makeH, clear } from './ui/dom.js';
import { renderDrills } from './ui/drillsView.js';
import { renderIPv4 } from './ui/ipv4View.js';
import { renderIPv6 } from './ui/ipv6View.js';
import { renderSummarize } from './ui/summarizeView.js';
import { renderVLSM } from './ui/vlsmView.js';

export const TOOLS = [
  { id: 'ipv4', label: 'IPv4', render: renderIPv4 },
  { id: 'vlsm', label: 'VLSM', render: renderVLSM },
  { id: 'ipv6', label: 'IPv6', render: renderIPv6 },
  { id: 'summarize', label: 'Supernet', render: renderSummarize },
  { id: 'convert', label: 'Binary', render: renderConvert },
  { id: 'drills', label: 'Drills', render: renderDrills },
];

export function parseHash(hash) {
  const raw = String(hash || '').replace(/^#/, '');
  const [id, query = ''] = raw.split('?');
  const tool = TOOLS.find((t) => t.id === id) ? id : 'ipv4';
  return { tool, params: new URLSearchParams(query) };
}

function safeStorage(win) {
  try {
    const s = win.localStorage;
    const k = '__subnetlab_test__';
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
}

/** Mount the app. Options exist so tests can inject a seed, storage and timing. */
export function start(doc, { win = doc.defaultView, storage = safeStorage(win), seed, debounceMs = 150 } = {}) {
  const h = makeH(doc);
  const nav = doc.getElementById('tabs');
  const main = doc.getElementById('app');
  const themeBtn = doc.getElementById('theme-toggle');
  let current = null;

  const applyTheme = (theme) => {
    doc.documentElement.dataset.theme = theme;
    if (themeBtn) {
      themeBtn.textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
      themeBtn.setAttribute('aria-pressed', String(theme === 'dark'));
    }
  };
  const savedTheme = storage?.getItem('subnetlab:theme');
  const prefersDark = win?.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
  applyTheme(savedTheme || (prefersDark ? 'dark' : 'light'));
  themeBtn?.addEventListener('click', () => {
    const next = doc.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try {
      storage?.setItem('subnetlab:theme', next);
    } catch {
      // ignore
    }
  });

  const buttons = TOOLS.map((t) =>
    h('a', { href: `#${t.id}`, role: 'tab', id: `tab-${t.id}`, 'aria-controls': 'app', dataset: { tool: t.id } }, t.label),
  );
  clear(nav).append(...buttons);

  const show = (toolId, params) => {
    const tool = TOOLS.find((t) => t.id === toolId);
    for (const b of buttons) {
      const active = b.dataset.tool === toolId;
      b.setAttribute('aria-selected', String(active));
      b.classList.toggle('active', active);
    }
    clear(main);
    const ctx = {
      h,
      doc,
      storage,
      seed,
      params,
      debounce: (fn) => debounce(fn, debounceMs),
      setParams(next) {
        // Keep the link shareable without adding history entries on every keystroke.
        const p = new URLSearchParams(next);
        const url = `#${toolId}${p.toString() ? `?${p}` : ''}`;
        if (win?.history?.replaceState && win.location.hash !== url) win.history.replaceState(null, '', url);
      },
    };
    current = { id: toolId, view: tool.render(main, ctx) };
    doc.title = `${tool.label} | SubnetLab`;
    return current;
  };

  const route = () => {
    const { tool, params } = parseHash(win?.location?.hash);
    if (current?.id === tool) return current;
    return show(tool, params);
  };

  win?.addEventListener('hashchange', route);
  route();
  return { show, route, get current() {
    return current;
  } };
}
