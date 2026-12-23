import { DrillSession, KIND_LABELS, LEVELS } from '../lib/drills.js';
import { clear } from './dom.js';

export function renderDrills(root, ctx) {
  const { h } = ctx;
  const level = h('select', { id: 'drill-level' }, Object.entries(LEVELS).map(([key, l]) => h('option', { value: key, text: l.label })));
  const length = h('select', { id: 'drill-length' }, [5, 10, 20].map((v) => h('option', { value: v, text: `${v} questions`, selected: v === 10 })));
  const startBtn = h('button', { type: 'button', id: 'drill-start', class: 'primary' }, 'Start drill');
  const stage = h('div', { class: 'drill-stage', 'aria-live': 'polite' });
  const best = h('p', { class: 'muted', id: 'drill-best' });
  let session = null;

  const showBest = () => {
    const probe = new DrillSession({ level: level.value, storage: ctx.storage, seed: 1 });
    best.textContent = probe.bestScore ? `Best score at this level: ${probe.bestScore}` : 'No best score at this level yet.';
  };

  const progress = () =>
    h(
      'div',
      { class: 'drill-progress' },
      h('progress', { max: session.length, value: session.asked, 'aria-label': 'Progress' }),
      h('span', { text: `Question ${Math.min(session.asked + 1, session.length)} of ${session.length}` }),
      h('span', { text: `Score ${session.score}` }),
      h('span', { text: `Streak ${session.streak}` }),
    );

  const ask = () => {
    clear(stage);
    const q = session.next();
    if (!q) return finish();
    const answer = h('input', { id: 'drill-answer', type: 'text', placeholder: q.placeholder, autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Your answer' });
    const form = h(
      'form',
      { class: 'drill-card card', id: 'drill-form' },
      h('p', { class: 'kind', text: q.title }),
      h('p', { class: 'prompt', id: 'drill-prompt', text: q.prompt }),
      h('div', { class: 'answer-row' }, answer, h('button', { type: 'submit', class: 'primary', id: 'drill-submit' }, 'Check'), h('button', { type: 'button', class: 'secondary', id: 'drill-skip', onclick: () => feedback(session.skip()) }, 'Skip')),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!answer.value.trim()) {
        answer.focus();
        return;
      }
      feedback(session.answer(answer.value));
    });
    stage.append(progress(), form);
    answer.focus();
  };

  const feedback = (r) => {
    clear(stage);
    const next = h('button', { type: 'button', class: 'primary', id: 'drill-next', onclick: ask }, session.asked >= session.length ? 'See results' : 'Next question');
    stage.append(
      progress(),
      h(
        'div',
        { class: `drill-card card ${r.correct ? 'right' : 'wrong'}`, id: 'drill-feedback' },
        h('p', { class: 'kind', text: r.question.title }),
        h('p', { class: 'prompt', text: r.question.prompt }),
        h('p', { class: 'verdict', text: r.correct ? `Correct! +${r.points}` : r.given.trim() ? `Not quite. The answer is ${r.expected}.` : `Skipped. The answer is ${r.expected}.` }),
        r.note ? h('p', { class: 'muted', text: r.note }) : null,
        h('ol', { class: 'steps' }, r.explanation.map((s) => h('li', { text: s }))),
        next,
      ),
    );
    next.focus();
  };

  const finish = () => {
    clear(stage);
    const s = session.summary();
    stage.append(
      h(
        'div',
        { class: 'card drill-summary', id: 'drill-summary' },
        h('h3', { text: `${s.correct} of ${s.asked} right (${Math.round(s.accuracy * 100)}%)` }),
        h('p', { text: `Score ${s.score}. Best streak ${s.bestStreak}. Best score at this level ${s.bestScore}.` }),
        s.weakest.length
          ? h('div', {}, h('p', { text: 'Worth another look:' }), h('ul', {}, s.weakest.map((w) => h('li', { text: `${KIND_LABELS[w.kind]}: ${w.correct} of ${w.asked}` }))))
          : h('p', { text: 'A clean sheet. Try the next level up.' }),
        h('button', { type: 'button', class: 'primary', onclick: start }, 'Go again'),
      ),
    );
    showBest();
  };

  function start() {
    session = new DrillSession({ level: level.value, length: Number(length.value), storage: ctx.storage, seed: ctx.seed });
    ask();
  }

  startBtn.addEventListener('click', start);
  level.addEventListener('change', showBest);

  root.append(
    h('h2', { text: 'Practice drills' }),
    h('p', { text: 'Questions are made up fresh each time and every answer comes with the working, so you can learn the method and not just the result.' }),
    h('div', { class: 'form-row inline' }, h('label', { for: 'drill-level', text: 'Level' }), level, h('label', { for: 'drill-length', text: 'Length' }), length, startBtn),
    best,
    stage,
  );
  showBest();
  return { start, stage, level, length, get session() {
    return session;
  } };
}
