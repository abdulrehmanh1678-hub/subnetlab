import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { start } from '../../src/main.js';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

export function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    map,
  };
}

/** Mount the real app in jsdom. Scripts in the HTML are not run; we call start() ourselves. */
export function mount(hash = '#ipv4', { seed = 1234, storage = memoryStorage() } = {}) {
  const dom = new JSDOM(html, { url: `http://localhost/${hash}`, pretendToBeVisual: true });
  const { window } = dom;
  const app = start(window.document, { win: window, storage, seed, debounceMs: 0 });
  const $ = (sel) => window.document.querySelector(sel);
  const $$ = (sel) => [...window.document.querySelectorAll(sel)];
  const type = async (sel, value) => {
    const el = $(sel);
    el.value = value;
    el.dispatchEvent(new window.Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 5));
  };
  const change = (sel, value) => {
    const el = $(sel);
    el.value = value;
    el.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  const go = async (newHash) => {
    window.location.hash = newHash;
    await new Promise((r) => setTimeout(r, 5));
  };
  const text = (sel = '#app') => $(sel)?.textContent ?? '';
  return { dom, window, app, storage, $, $$, type, change, go, text };
}
