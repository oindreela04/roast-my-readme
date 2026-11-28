import './style.css';
import './interactive.css';
import { resolveVariant, recordExposure, track, flush } from './experiment.js';
import { analyze } from './analyzer.js';
import { roastLine, roastHeadline, checklistHeadline, reaction, copiedToast, noReadmeHeadline } from './voice.js';
import { renderMarkdown } from './markdown.js';
import { burst } from './confetti.js';

// The ONLY difference between the two experiment versions is tone: the
// headline and the first line of each fix card. Everything interactive
// (scan, builder, preview, confetti) is identical in both.

const GH = import.meta.env.VITE_GITHUB_API || 'https://api.github.com';
const $ = (s) => document.querySelector(s);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let variant = 'fixes_first';
let current = null;
let rated = false;
const selected = new Set();
let celebrated = false;
let shownScore = 0;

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
  $('#again').addEventListener('click', goHome);
  $('#add-all').addEventListener('click', toggleAll);
  $('#share').addEventListener('click', share);
  $('#b-copy').addEventListener('click', () => copySelected('bar'));
  $('#b-preview').addEventListener('click', openPreview);
  $('#pv-close').addEventListener('click', () => $('#preview-dlg').close());
  $('#pv-copy').addEventListener('click', () => copySelected('preview'));
  $('#preview-dlg').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  document.querySelectorAll('.pv-tab').forEach((t) => t.addEventListener('click', () => setTab(t.dataset.tab)));
  document.querySelectorAll('.rate-btn').forEach((b) => b.addEventListener('click', () => rate(+b.dataset.rate)));
  $('#repo-input').addEventListener('input', () => ($('#form-error').hidden = true));
  addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA' && !$('#hero').hidden) { e.preventDefault(); $('#repo-input').focus(); }
  });

  const deep = new URLSearchParams(location.search).get('repo');
  if (deep) { $('#repo-input').value = deep; runRepo(deep); }
}

function goHome() {
  $('#report').hidden = true; $('#builder').hidden = true; $('#hero').hidden = false;
  $('#repo-input').select(); scrollTo({ top: 0, behavior: 'smooth' });
}

function parseRepo(input) {
  const s = input.trim().replace(/\.git$/, '').replace(/\/+$/, '');
  const m = s.match(/(?:github\.com[/:])?([A-Za-z0-9-_.]+)\/([A-Za-z0-9-_.]+)$/);
  return m ? { owner: m[1], repo: m[2] } : null;
}

function showError(msg) {
  $('#scan').hidden = true;
  $('#form-error').innerHTML = msg;
  $('#form-error').hidden = false;
  document.querySelectorAll('[data-open-paste]').forEach((b) => b.addEventListener('click', () => { $('#paste').hidden = false; $('#paste-input').focus(); }));
}

// ---------- scanning ----------

const SCAN_LABELS = ['Project title', 'One-line pitch', 'Screenshot or GIF', 'Live demo link', 'Install / getting started', 'Usage / features', 'Code example', 'Tech stack', 'Clear sections', 'Right length', 'License', 'Contributing', 'Badges', 'Image alt text', 'Repo topics & description'];

function startScan(title) {
  $('#form-error').hidden = true;
  $('#scan-title').textContent = title;
  $('#scan-list').innerHTML = SCAN_LABELS.map((l) => `<li data-label="${esc(l)}"><span class="mark">·</span>${esc(l)}</li>`).join('');
  $('#scan').hidden = false;
}

async function finishScan(r) {
  const pass = new Set(r.passed.map((c) => c.label));
  $('#scan-title').textContent = 'Scoring…';
  const items = [...$('#scan-list').children];
  for (const li of items) {
    const ok = pass.has(li.dataset.label);
    li.classList.add(ok ? 'ok' : 'no');
    li.querySelector('.mark').textContent = ok ? '✓' : '✗';
    if (!reduceMotion) await sleep(55);
  }
  if (!reduceMotion) await sleep(250);
  $('#scan').hidden = true;
}

async function runRepo(input) {
  const parsed = parseRepo(input);
  if (!parsed) return showError('Enter a repo like <code>owner/repo</code> or paste a GitHub URL.');
  const btn = $('#analyze');
  btn.disabled = true; btn.classList.add('busy');
  startScan(`Reading ${parsed.owner}/${parsed.repo}…`);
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
    const r = analyze({ owner: meta.owner?.login || parsed.owner, repo: meta.name || parsed.repo, readme, meta });
    await finishScan(r);
    report(r, !readmeRes.ok);
  } catch (e) {
    showError('Couldn\'t reach GitHub. <button class="link-btn inline" data-open-paste>Paste the README instead</button>.');
  } finally {
    btn.disabled = false; btn.classList.remove('busy');
  }
}

async function runPaste() {
  const text = $('#paste-input').value;
  if (!text.trim()) { $('#paste-input').focus(); return; }
  const title = (text.match(/^#\s+(.+)$/m) || [])[1] || 'your-project';
  const r = analyze({ owner: 'you', repo: title.trim().slice(0, 40), readme: text, meta: null });
  startScan('Reading your README…');
  await finishScan(r);
  report(r, false);
}

// ---------- report ----------

function report(r, missingReadme) {
  current = r;
  selected.clear();
  celebrated = r.score >= 100;
  track('repo_analyzed');
  $('#hero').hidden = true;
  $('#report').hidden = false;
  $('#repo-name').textContent = r.slug.startsWith('you/') ? 'pasted README' : r.slug;

  $('#headline').textContent = missingReadme
    ? noReadmeHeadline(variant)
    : variant === 'roast_first' ? roastHeadline(r.score, r.failed, r.slug) : checklistHeadline(r.score, r.failed);

  $('#fixes').innerHTML = r.failed.map((c, i) => `
    <li class="fix card" style="--i:${i}" data-id="${c.id}">
      <div class="fix-head">
        <span class="fix-n">${String(i + 1).padStart(2, '0')}</span>
        <div class="fix-titles">
          ${variant === 'roast_first'
            ? `<p class="roast">${esc(roastLine(c, r.words, r.slug))}</p><p class="why"><strong>${esc(c.label)}.</strong> ${esc(c.why)}</p>`
            : `<h3>${esc(c.label)}</h3><p class="why">${esc(c.why)}</p>`}
        </div>
        <button type="button" class="add-btn" data-id="${c.id}" aria-pressed="false" title="Add this fix to your new README">
          <span class="add-icon" aria-hidden="true">+</span><span class="add-pts">${c.weight}</span>
        </button>
      </div>
      <div class="fix-body">
        <pre class="${c.fixIsText ? 'text' : ''}"><code>${esc(c.fix)}</code></pre>
        <button type="button" class="btn-ghost copy" data-id="${c.id}">Copy fix</button>
      </div>
    </li>`).join('');
  document.querySelectorAll('.fix .copy').forEach((b) => b.addEventListener('click', () => copyOne(b)));
  document.querySelectorAll('.add-btn').forEach((b) => b.addEventListener('click', () => toggle(b.dataset.id)));

  $('#add-all').hidden = r.failed.length === 0;
  $('#passed-count').textContent = `${r.passed.length} of ${r.passed.length + r.failed.length}`;
  $('#passed').innerHTML = r.passed.map((c) => `<li>✓ ${esc(c.label)} <span>+${c.weight}</span></li>`).join('');
  rated = false;
  $('#thanks').hidden = true;
  document.querySelectorAll('.rate-btn').forEach((b) => { b.disabled = false; b.classList.remove('on'); });

  shownScore = 0;
  $('#b-from').textContent = r.score;
  $('#builder').hidden = r.failed.length === 0;
  updateBuilder(false);
  animateDial(r.score, r.score);

  scrollTo({ top: 0 });
  // The visitor can now see the tone. This is the exposure.
  requestAnimationFrame(() => recordExposure());
}

function projected() {
  return current.score + current.failed.filter((c) => selected.has(c.id)).reduce((s, c) => s + c.weight, 0);
}

function toggle(id) {
  const added = !selected.has(id);
  if (added) selected.add(id); else selected.delete(id);
  updateBuilder(true);
  react({ added, check: current.failed.find((c) => c.id === id) });
}

function toggleAll() {
  const all = current.failed.every((c) => selected.has(c.id));
  current.failed.forEach((c) => (all ? selected.delete(c.id) : selected.add(c.id)));
  updateBuilder(true);
  react({ added: !all, check: null });
}

// A speech bubble by the dial that reacts to each change, in the version's voice.
function react({ added, check }) {
  const el = $('#reaction');
  el.textContent = reaction(variant, { added, check, projected: projected() });
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(react.t); react.t = setTimeout(() => el.classList.remove('show'), 2600);
}

function updateBuilder(animate) {
  const p = projected();
  const n = selected.size;
  document.querySelectorAll('.fix').forEach((li) => {
    const on = selected.has(li.dataset.id);
    li.classList.toggle('picked', on);
    const b = li.querySelector('.add-btn');
    b.setAttribute('aria-pressed', on);
    b.querySelector('.add-icon').textContent = on ? '✓' : '+';
  });
  const all = current.failed.length > 0 && current.failed.every((c) => selected.has(c.id));
  $('#add-all').textContent = all ? 'Clear selection' : 'Add all fixes';
  $('#b-text').textContent = n === 0 ? 'Tap + on a fix to build your new README' : `${n} fix${n === 1 ? '' : 'es'} selected`;
  $('#b-copy').disabled = $('#b-preview').disabled = n === 0;
  $('#builder').classList.toggle('active', n > 0);
  countTo($('#b-to'), p);
  if (animate) animateDial(current.score, p);
  if (p >= 100 && !celebrated) { celebrated = true; burst($('#confetti')); }
  if (p < 100 && current.score < 100) celebrated = false;
}

// Dial: solid arc = current score, ghost arc = projected score.
function animateDial(score, target) {
  const dial = $('#dial');
  const num = $('#score-num');
  const from = shownScore;
  const band = (v) => (v >= 80 ? 'good' : v >= 50 ? 'mid' : 'bad');
  dial.style.setProperty('--p', score);
  dial.dataset.band = band(target);
  dial.classList.toggle('projecting', target > score);
  $('#dial-of').textContent = target > score ? `/100 · was ${score}` : '/100';
  const start = performance.now();
  const dur = reduceMotion ? 0 : 700;
  const step = (t) => {
    const k = dur ? Math.min(1, (t - start) / dur) : 1;
    const v = Math.round(from + (target - from) * (1 - Math.pow(1 - k, 3)));
    num.textContent = v;
    dial.style.setProperty('--q', v);
    shownScore = v;
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function countTo(el, target) {
  const from = +el.textContent || 0;
  const start = performance.now();
  const dur = reduceMotion ? 0 : 400;
  const step = (t) => {
    const k = dur ? Math.min(1, (t - start) / dur) : 1;
    el.textContent = Math.round(from + (target - from) * k);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------- preview + copy ----------

function selectedFixes() {
  return current.failed.filter((c) => selected.has(c.id));
}

function selectedMarkdown() {
  return selectedFixes().filter((c) => !c.fixIsText).map((c) => c.fix).join('\n\n');
}

function openPreview() {
  const md = selectedMarkdown();
  const textOnly = selectedFixes().filter((c) => c.fixIsText);
  $('#pv-rendered').innerHTML = md ? renderMarkdown(md) : '<p class="muted">The selected fixes are repo settings, not README text.</p>';
  $('#pv-markdown').textContent = md;
  $('#pv-note').textContent = textOnly.length ? `Also do on GitHub: ${textOnly.map((c) => c.label).join(', ')}` : `Score after these fixes: ${projected()}/100`;
  setTab('rendered');
  $('#preview-dlg').showModal();
}

function setTab(tab) {
  document.querySelectorAll('.pv-tab').forEach((t) => { const on = t.dataset.tab === tab; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
  $('#pv-rendered').hidden = tab !== 'rendered';
  $('#pv-markdown').hidden = tab !== 'markdown';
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
  setTimeout(() => { btn.textContent = 'Copy fix'; btn.classList.remove('done'); }, 1500);
  if (!selected.has(c.id)) toggle(c.id); // copying a fix counts it toward the projected score
  track('fix_copied');
  flush();
}

async function copySelected(where) {
  const md = selectedMarkdown();
  if (!selected.size) return;
  await copyText(md || selectedFixes().map((c) => c.fix).join('\n'));
  toast(copiedToast(variant, selected.size));
  if (where === 'preview') { $('#pv-copy').textContent = 'Copied ✓'; setTimeout(() => ($('#pv-copy').textContent = 'Copy to clipboard'), 1500); }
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
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.classList.remove('show'); setTimeout(() => (t.hidden = true), 300); }, 2400);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
