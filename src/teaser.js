// Interactive "try it" card on the home page. Identical in both experiment
// versions (neutral wording, no tracking): it only shows what the report does.
import './teaser.css';

const SAMPLE = { base: 46, fixes: [
  { id: 'shot', label: 'Add a screenshot', pts: 12, icon: '🖼️' },
  { id: 'demo', label: 'Add a live demo link', pts: 12, icon: '🔗' },
  { id: 'install', label: 'Add install steps', pts: 12, icon: '⚙️' },
  { id: 'license', label: 'Add a license', pts: 7, icon: '📄' },
  { id: 'stack', label: 'List the tech stack', pts: 6, icon: '🧱' },
  { id: 'badges', label: 'Add badges', pts: 3, icon: '🏷️' },
] };

const root = document.querySelector('#teaser');
if (root) mount(root);

function mount(el) {
  const on = new Set();
  el.innerHTML = `
    <div class="t-head"><span class="t-live">● LIVE DEMO</span> Tap the fixes and watch the score climb. Your repo gets the same thing, written for it.</div>
    <div class="t-body">
      <div class="t-dial" style="--p:${SAMPLE.base};--q:${SAMPLE.base}"><span class="t-num">${SAMPLE.base}</span><span class="t-of">/100</span></div>
      <ul class="t-list">${SAMPLE.fixes.map((f) => `
        <li><button type="button" class="t-fix" data-id="${f.id}" aria-pressed="false">
          <span class="t-icon">${f.icon}</span><span class="t-label">${f.label}</span><span class="t-pts">+${f.pts}</span><span class="t-check">+</span>
        </button></li>`).join('')}
      </ul>
    </div>
    <div class="t-foot"><span class="t-msg">sample-hackathon-app · ${SAMPLE.base}/100</span><button type="button" class="t-cta">Now check your repo ↑</button></div>`;

  const dial = el.querySelector('.t-dial');
  const num = el.querySelector('.t-num');
  const msg = el.querySelector('.t-msg');
  let shown = SAMPLE.base;

  el.querySelectorAll('.t-fix').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.id;
    on.has(id) ? on.delete(id) : on.add(id);
    b.setAttribute('aria-pressed', on.has(id));
    b.querySelector('.t-check').textContent = on.has(id) ? '✓' : '+';
    const target = SAMPLE.base + SAMPLE.fixes.filter((f) => on.has(f.id)).reduce((s, f) => s + f.pts, 0);
    animate(target);
    msg.textContent = target >= 100 ? 'sample-hackathon-app · 100/100, judge-ready 🎉' : `sample-hackathon-app · ${SAMPLE.base} → ${target}`;
  }));
  el.querySelector('.t-cta').addEventListener('click', () => {
    const input = document.querySelector('#repo-input');
    input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    input.focus();
  });

  // Gentle auto-play hint: tap the first fix once if the visitor hasn't interacted.
  setTimeout(() => {
    if (on.size === 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const first = el.querySelector('.t-fix');
      first.classList.add('hint');
      setTimeout(() => first.classList.remove('hint'), 1600);
    }
  }, 1800);

  function animate(target) {
    const from = shown, start = performance.now(), dur = 600;
    dial.dataset.band = target >= 80 ? 'good' : target >= 50 ? 'mid' : 'bad';
    const step = (t) => {
      const k = Math.min(1, (t - start) / dur);
      shown = Math.round(from + (target - from) * (1 - Math.pow(1 - k, 3)));
      num.textContent = shown;
      dial.style.setProperty('--q', shown);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}
