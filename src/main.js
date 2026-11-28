import './style.css';
import { resolveVariant, recordExposure, track, flush } from './experiment.js';
import { analyze, roastHeadline, checklistHeadline } from './analyzer.js';

const GH = import.meta.env.VITE_GITHUB_API || 'https://api.github.com';
const $ = (s) => document.querySelector(s);
let variant = 'fixes_first';
let current = null;
let rated = false;

init();

async function init() {
  const repoUrl = import.meta.env.VITE_REPO_URL;
  if (repoUrl) $('#repo-link').href = repoUrl; else $('#repo-link').remove();

  const s = await resolveVariant();
  variant = s.variant;
  document.documentElement.dataset.variant = variant;
  if (s.source === 'preview') $('#preview-note').hidden = false;
  $('#app').classList.remove('is-loading');

  $('#repo-form').addEventListener('submit', (e) => { e.preventDefault(); runRepo($('#repo-input').value); });
  document.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => { $('#repo-input').value = c.dataset.repo; runRepo(c.dataset.repo); }));
  $('#paste-toggle').addEventListener('click', () => { $('#paste').hidden = !$('#paste').hidden; if (!$('#paste').hidden) $('#paste-input').focus(); });
  $('#paste-go').addEventListener('click', runPaste);
  $('#again').addEventListener('click', () => { $('#report').hidden = true; $('#hero').hidden = false; $('#repo-input').select(); scrollTo({ top: 0, behavior: 'smooth' }); });
  $('#copy-all').addEventListener('click', copyAll);
  $('#share').addEventListener('click', share);
  document.querySelectorAll('.rate-btn').forEach((b) => b.addEventListener('click', () => rate(+b.dataset.rate)));
  $('#repo-input').addEventListener('input', () => ($('#form-error').hidden = true));

  // Deep link: /?repo=owner/name
  const deep = new URLSearchParams(location.search).get('repo');
  if (deep) { $('#repo-input').value = deep; runRepo(deep); }
}

function parseRepo(input) {
  const s = input.trim().replace(/\.git$/, '').replace(/\/+$/, '');
  const m = s.match(/(?:github\.com[/:])?([A-Za-z0-9-_.]+)\/([A-Za-z0-9-_.]+)$/);
  return m ? { owner: m[1], repo: m[2] } : null;
}

function showError(msg) {
  $('#form-error').innerHTML = msg;
  $('#form-error').hidden = false;
}

async function runRepo(input) {
  const parsed = parseRepo(input);
  if (!parsed) return showError('Enter a repo like <code>owner/repo</code> or paste a GitHub URL.');
  const btn = $('#analyze');
  btn.disabled = true; btn.classList.add('busy'); btn.firstChild.textContent = 'Reading… ';
  try {
    const [metaRes, readmeRes] = await Promise.all([
      fetch(`${GH}/repos/${parsed.owner}/${parsed.repo}`, { headers: { Accept: 'application/vnd.github+json' } }),
      fetch(`${GH}/repos/${parsed.owner}/${parsed.repo}/readme`, { headers: { Accept: 'application/vnd.github.raw+json' } }),
    ]);
    if (metaRes.status === 404) return showError('Repo not found, or it\'s private. <button class="link-btn inline" data-open-paste>Paste the README instead</button>.');
    if (metaRes.status === 403 || metaRes.status === 429) return showError('GitHub\'s hourly limit for your network was reached. <button class="link-btn inline" data-open-paste>Paste the README instead</button>.');
    if (!metaRes.ok) return showError('GitHub didn\'t respond. Try again in a moment.');
    const meta = await metaRes.json();
    const readme = readmeRes.ok ? await readmeRes.text() : '';
    report(analyze({ owner: meta.owner?.login || parsed.owner, repo: meta.name || parsed.repo, readme, meta }), !readmeRes.ok);
  } catch (e) {
    showError('Couldn\'t reach GitHub. <button class="link-btn inline" data-open-paste>Paste the README instead</button>.');
  } finally {
    btn.disabled = false; btn.classList.remove('busy'); btn.firstChild.textContent = 'Check it ';
    document.querySelectorAll('[data-open-paste]').forEach((b) => b.addEventListener('click', () => { $('#paste').hidden = false; $('#paste-input').focus(); }));
  }
}

function runPaste() {
  const text = $('#paste-input').value;
  if (!text.trim()) { $('#paste-input').focus(); return; }
  const title = (text.match(/^#\s+(.+)$/m) || [])[1] || 'your-project';
  report(analyze({ owner: 'you', repo: title.trim().slice(0, 40), readme: text, meta: null }), false);
}

function report(r, missingReadme) {
  current = r;
  track('repo_analyzed');
  $('#hero').hidden = true;
  $('#report').hidden = false;
  $('#repo-name').textContent = r.slug.startsWith('you/') ? 'pasted README' : r.slug;

  $('#headline').textContent = missingReadme
    ? (variant === 'roast_first' ? 'No README at all. The judges will be reading… the file tree?' : 'This repo has no README yet. Start with the fixes below.')
    : variant === 'roast_first' ? roastHeadline(r.score, r.failed, r.slug) : checklistHeadline(r.score, r.failed);

  animateScore(r.score);

  $('#fixes').innerHTML = r.failed.map((c, i) => `
    <li class="fix card" style="--i:${i}">
      <div class="fix-head">
        <span class="fix-n">${String(i + 1).padStart(2, '0')}</span>
        <div class="fix-titles">
          ${variant === 'roast_first'
            ? `<p class="roast">${esc(c.roast)}</p><p class="why"><strong>${esc(c.label)}.</strong> ${esc(c.why)}</p>`
            : `<h3>${esc(c.label)}</h3><p class="why">${esc(c.why)}</p>`}
        </div>
        <span class="pts">+${c.weight}</span>
      </div>
      <div class="fix-body">
        <pre class="${c.fixIsText ? 'text' : ''}"><code>${esc(c.fix)}</code></pre>
        <button type="button" class="btn-ghost copy" data-id="${c.id}">Copy fix</button>
      </div>
    </li>`).join('');
  document.querySelectorAll('.fix .copy').forEach((b) => b.addEventListener('click', () => copyOne(b)));

  $('#copy-all').hidden = r.failed.length === 0;
  $('#passed-count').textContent = `${r.passed.length} of ${r.passed.length + r.failed.length}`;
  $('#passed').innerHTML = r.passed.map((c) => `<li>✓ ${esc(c.label)} <span>+${c.weight}</span></li>`).join('');
  rated = false;
  $('#thanks').hidden = true;
  document.querySelectorAll('.rate-btn').forEach((b) => { b.disabled = false; b.classList.remove('on'); });

  scrollTo({ top: 0 });
  // The visitor can now see the tone. This is the exposure.
  requestAnimationFrame(() => recordExposure());
}

function animateScore(target) {
  const dial = $('#dial');
  const num = $('#score-num');
  dial.dataset.band = target >= 80 ? 'good' : target >= 50 ? 'mid' : 'bad';
  const start = performance.now();
  const dur = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900;
  const step = (t) => {
    const k = dur ? Math.min(1, (t - start) / dur) : 1;
    const v = Math.round(target * (1 - Math.pow(1 - k, 3)));
    num.textContent = v;
    dial.style.setProperty('--p', v);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }
}

async function copyOne(btn) {
  const c = current.failed.find((x) => x.id === btn.dataset.id);
  await copyText(c.fix);
  btn.textContent = 'Copied ✓';
  btn.classList.add('done');
  setTimeout(() => (btn.textContent = 'Copy fix'), 1500);
  track('fix_copied');
  flush();
}

async function copyAll() {
  const text = current.failed.filter((c) => !c.fixIsText).map((c) => c.fix).join('\n\n');
  await copyText(text);
  toast(`Copied ${current.failed.filter((c) => !c.fixIsText).length} fixes. Paste them into your README.md`);
  track('fix_copied');
  flush();
}

async function share() {
  const url = `${location.origin}/?repo=${encodeURIComponent(current.slug)}`;
  const text = variant === 'roast_first'
    ? `My README got roasted 🔥 ${current.score}/100: "${$('#headline').textContent}" Is yours judge-ready?`
    : `My README scored ${current.score}/100 for judge-readiness. Check yours:`;
  track('report_shared');
  flush();
  if (navigator.share) {
    try { await navigator.share({ text, url }); return; } catch { /* fall through */ }
  }
  open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`, '_blank', 'noopener');
}

function rate(v) {
  if (rated) return;
  rated = true;
  document.querySelectorAll('.rate-btn').forEach((b) => { b.disabled = true; b.classList.toggle('on', +b.dataset.rate === v); });
  $('#thanks').hidden = false;
  track('report_rated', v);
  flush();
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.classList.remove('show'); setTimeout(() => (t.hidden = true), 300); }, 2200);
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
