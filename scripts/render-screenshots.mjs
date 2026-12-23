// Render README screenshots as SVG from the real app running in jsdom.
// Every value drawn here is read from the app's DOM, so the pictures stay honest:
// run `npm run screenshots` after changing the UI.
import { writeFileSync, mkdirSync } from 'node:fs';
import { mount } from '../tests/helpers/dom.js';

const out = new URL('../docs/', import.meta.url);
mkdirSync(out, { recursive: true });

const C = {
  bg: '#f6f8f8', panel: '#ffffff', text: '#13201f', muted: '#5b6b6a', border: '#d9e2e1',
  accent: '#0f766e', net: '#0f766e', netBg: '#ccfbf1', host: '#9a3412', hostBg: '#ffedd5', ok: '#15803d', bad: '#b91c1c',
};
const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const MONO = "ui-monospace, Menlo, Consolas, 'Liberation Mono', monospace";
const W = 960;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const text = (x, y, s, { size = 15, fill = C.text, font = SANS, weight = 400, anchor = 'start' } = {}) =>
  `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(s)}</text>`;
const rect = (x, y, w, h, fill, { r = 0, stroke = 'none' } = {}) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}"/>`;

function frame(ui, active, bodyHeight, body) {
  const tabs = ui.$$('#tabs a').map((a) => a.textContent);
  const height = 64 + bodyHeight + 24;
  let x = 170;
  const pills = tabs
    .map((t) => {
      const w = t.length * 8.5 + 28;
      const on = t === active;
      const s = rect(x, 18, w, 30, on ? C.accent : 'none', { r: 15 }) + text(x + w / 2, 38, t, { fill: on ? '#fff' : C.text, weight: 500, anchor: 'middle' });
      x += w + 6;
      return s;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}">
${rect(0.5, 0.5, W - 1, height - 1, C.bg, { r: 14, stroke: C.border })}
<path d="M14 0.5H${W - 14}a13.5 13.5 0 0 1 13.5 13.5V64H0.5V14A13.5 13.5 0 0 1 14 0.5z" fill="${C.panel}" stroke="${C.border}"/>
${rect(20, 19, 28, 28, C.accent, { r: 7 })}
<path d="M34 25v6M34 31l-7 7M34 31l7 7" stroke="#ecfeff" stroke-width="2.4" fill="none" stroke-linecap="round"/>
${text(58, 39, 'SubnetLab', { size: 18, weight: 700 })}
${pills}
<g transform="translate(0,64)">${body}</g>
</svg>
`;
}

function card(y, h) {
  return rect(24, y, W - 48, h, C.panel, { r: 12, stroke: C.border });
}

function factsGrid(facts, y, cols = 3) {
  const colW = (W - 96) / cols;
  return facts
    .map(([label, value], i) => {
      const x = 48 + (i % cols) * colW;
      const yy = y + Math.floor(i / cols) * 50;
      const v = value.length > 34 ? value.slice(0, 33) + '…' : value;
      return text(x, yy, label.toUpperCase(), { size: 11, fill: C.muted, weight: 600 }) + text(x, yy + 20, v, { size: 15, font: MONO });
    })
    .join('');
}

function readFacts(root) {
  return [...root.querySelectorAll('.fact')].map((f) => [f.querySelector('dt').textContent, f.querySelector('dd').textContent.trim()]);
}

async function ipv4Shot() {
  const ui = mount('#ipv4');
  await ui.type('#ipv4-input', '172.16.45.200/20');
  const cards = ui.$$('#app .card');
  const title = cards[0].querySelector('h3').textContent;
  const facts = readFacts(cards[0]).slice(0, 12);
  const rows = Math.ceil(facts.length / 3);
  const factsH = 60 + rows * 50;
  let body = card(16, factsH) + text(48, 50, title, { size: 18, font: MONO, weight: 700 }) + factsGrid(facts, 82);

  const by = 16 + factsH + 16;
  const lines = ui.$$('.bit-line');
  const bitsH = 70 + lines.length * 32;
  body += card(by, bitsH) + text(48, by + 34, 'In binary', { size: 17, font: MONO, weight: 700 });
  body += rect(170, by + 21, 108, 20, C.netBg, { r: 4 }) + text(224, by + 36, 'network bits', { size: 13, fill: C.net, anchor: 'middle' });
  body += rect(286, by + 21, 90, 20, C.hostBg, { r: 4 }) + text(331, by + 36, 'host bits', { size: 13, fill: C.host, anchor: 'middle' });
  lines.forEach((line, i) => {
    const y = by + 72 + i * 32;
    body += text(48, y, line.querySelector('.bit-label').textContent, { size: 14, fill: C.muted });
    let x = 160;
    for (const span of line.querySelectorAll('.bits span')) {
      if (span.classList.contains('dot')) {
        body += text(x + 2, y, '.', { size: 16, font: MONO, fill: C.muted });
        x += 10;
        continue;
      }
      const net = span.classList.contains('net');
      body += rect(x, y - 16, 13, 22, net ? C.netBg : C.hostBg) + text(x + 6.5, y, span.textContent, { size: 15, font: MONO, fill: net ? C.net : C.host, anchor: 'middle' });
      x += 14;
    }
  });
  return frame(ui, 'IPv4', by + bitsH, body);
}

async function vlsmShot() {
  const ui = mount('#vlsm');
  const c = ui.$('#app .card');
  const title = c.querySelector('h3').textContent;
  const segs = [...c.querySelectorAll('.meter-seg')].map((s) => parseFloat(s.getAttribute('style').match(/width:([\d.]+)%/)[1]));
  const facts = readFacts(c).map(([l, v]) => [l, v.replace(/ of allocated addresses/, ' used')]);
  const headers = [...c.querySelectorAll('thead th')].map((t) => t.textContent);
  const rows = [...c.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent));
  const free = c.querySelector('p strong')?.parentElement.textContent ?? '';

  const h = 130 + 60 + 40 + rows.length * 34 + 50;
  let body = card(16, h) + text(48, 50, title, { size: 18, font: MONO, weight: 700 });
  const mw = W - 96;
  body += rect(48, 66, mw, 14, C.hostBg, { r: 7 });
  let x = 48;
  for (const pct of segs) {
    const w = (pct / 100) * mw;
    body += rect(x, 66, Math.max(w - 2, 1), 14, C.accent);
    x += w;
  }
  body += factsGrid(facts, 108, 4);
  const cols = [48, 160, 210, 350, 482, 727, 852];
  const ty = 190;
  body += headers.map((t, i) => text(cols[i], ty, t, { size: 13, weight: 700 })).join('');
  body += `<line x1="48" x2="${W - 48}" y1="${ty + 10}" y2="${ty + 10}" stroke="${C.border}"/>`;
  rows.forEach((r, i) => {
    const y = ty + 36 + i * 34;
    body += r.map((cell, j) => text(cols[j], y, cell, { size: 13, font: j === 0 ? SANS : MONO })).join('');
    body += `<line x1="48" x2="${W - 48}" y1="${y + 12}" y2="${y + 12}" stroke="${C.border}"/>`;
  });
  body += text(48, ty + 36 + rows.length * 34 + 18, free, { size: 14 });
  return frame(ui, 'VLSM', 16 + h, body);
}

async function drillShot() {
  const ui = mount('#drills', { seed: 2026 });
  ui.change('#drill-level', 'intermediate');
  ui.$('#drill-start').click();
  const view = ui.app.current.view;
  // Answer two questions so the progress bar and streak have something to show.
  for (let i = 0; i < 2; i++) {
    ui.$('#drill-answer').value = view.session.current.answer;
    ui.$('#drill-form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
    ui.$('#drill-next').click();
  }
  while (!['network', 'broadcast'].includes(view.session.current.kind)) {
    ui.$('#drill-answer').value = view.session.current.answer;
    ui.$('#drill-form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
    ui.$('#drill-next').click();
  }
  ui.$('#drill-answer').value = view.session.current.answer;
  ui.$('#drill-form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));

  const progress = [...ui.$$('.drill-progress span')].map((s) => s.textContent);
  const bar = ui.$('.drill-progress progress');
  const fb = ui.$('#drill-feedback');
  const kind = fb.querySelector('.kind').textContent;
  const prompt = fb.querySelector('.prompt').textContent;
  const verdict = fb.querySelector('.verdict').textContent;
  const steps = [...fb.querySelectorAll('.steps li')].map((li) => li.textContent);

  let body = text(24, 44, 'Practice drills', { size: 24, weight: 700 });
  const pw = 360;
  const frac = Number(bar.getAttribute('value')) / Number(bar.getAttribute('max'));
  body += rect(24, 64, pw, 10, C.border, { r: 5 }) + rect(24, 64, pw * frac, 10, C.accent, { r: 5 });
  progress.forEach((p, i) => {
    body += text(400 + i * 150, 74, p, { size: 14, fill: C.muted });
  });
  const h = 150 + steps.length * 28;
  body += rect(24, 96, W - 48, h, C.panel, { r: 12, stroke: C.ok });
  body += text(48, 128, kind.toUpperCase(), { size: 12, fill: C.muted, weight: 600 });
  body += text(48, 160, prompt, { size: 20, weight: 600 });
  body += text(48, 194, verdict, { size: 16, weight: 700, fill: C.ok });
  steps.forEach((s, i) => {
    const t = s.length > 110 ? s.slice(0, 109) + '…' : s;
    body += text(48, 230 + i * 28, `${i + 1}.`, { size: 15, fill: C.muted }) + text(72, 230 + i * 28, t, { size: 15 });
  });
  return frame(ui, 'Drills', 96 + h, body);
}

const shots = { 'ipv4.svg': await ipv4Shot(), 'vlsm.svg': await vlsmShot(), 'drills.svg': await drillShot() };
for (const [name, svg] of Object.entries(shots)) {
  writeFileSync(new URL(name, out), svg);
  console.log(`docs/${name}`);
}
