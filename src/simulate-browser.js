// Browser version of sim/simulate.mjs: same personas, same SDK calls.
// Open /simulate.html?env=<DEVELOPMENT client-side key>
import { createFlagsmithInstance } from '@flagsmith/flagsmith';
import { PERSONAS, P_ANALYZE, applyAA } from '../sim/model.mjs';

const FLAG = 'result_tone';
const params = new URLSearchParams(location.search);
const ENV = params.get('env');
const $ = (s) => document.querySelector(s);
const out = $('#out');
const log = (s) => { out.textContent += s + '\n'; out.scrollTop = out.scrollHeight; };

if (!ENV) { $('#keynote').textContent = 'Add ?env=<your Development client-side key> to the URL.'; $('#go').disabled = true; }
else if (ENV === import.meta.env.VITE_FLAGSMITH_ENV_KEY) { $('#keynote').textContent = 'That is the Production key the live app uses. Use the Development key so simulated and real visitors stay separate.'; $('#go').disabled = true; }
else $('#keynote').textContent = `Environment: ${ENV}`;

if (params.get('users')) $('#users').value = params.get('users');

$('#go').addEventListener('click', run);

async function run() {
  $('#go').disabled = true;
  const personas = structuredClone(PERSONAS);
  if ($('#aa').checked) applyAA(personas);
  const USERS = +$('#users').value, CONC = +$('#conc').value;
  const RUN = Math.random().toString(36).slice(2, 8);
  const tally = { fixes_first: t(), roast_first: t(), bounced: 0, notEnrolled: 0, errors: 0 };
  out.textContent = `run=${RUN}  visitors=${USERS}  ${$('#aa').checked ? 'A/A' : 'planted effect'}\n`;
  const expCopy = (v) => Object.values(personas).reduce((s, p) => s + p.share * p[v].copy, 0);
  log(`Planted fix_copied: fixes_first ${(expCopy('fixes_first') * 100).toFixed(1)}%  roast_first ${(expCopy('roast_first') * 100).toFixed(1)}%\n`);

  let next = 0, done = 0;
  const started = performance.now();
  async function worker() {
    while (next < USERS) {
      const i = next++;
      try { await visit(`sim_${RUN}_${String(i).padStart(5, '0')}`, personas, tally); }
      catch (e) { tally.errors++; if (tally.errors <= 3) log('visit failed: ' + e.message); }
      done++;
      if (done % 25 === 0 || done === USERS) {
        $('#bar').style.width = `${(done / USERS) * 100}%`;
        document.title = `${done}/${USERS} · simulator`;
      }
      if (done % 500 === 0) log(`  ${done}/${USERS}  (${((performance.now() - started) / 1000).toFixed(0)}s)`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONC, USERS) }, worker));

  log('\ntone          exposed  fix_copied   shared   👍 mean');
  for (const k of ['fixes_first', 'roast_first']) {
    const x = tally[k];
    const pc = (n, d) => (d ? ((n / d) * 100).toFixed(1) + '%' : '–');
    log(`${k.padEnd(12)} ${String(x.exposed).padStart(8)} ${pc(x.copied, x.exposed).padStart(11)} ${pc(x.shared, x.exposed).padStart(8)} ${pc(x.up, x.rated).padStart(9)}`);
  }
  log(`\n${tally.bounced} left before seeing a report · ${tally.notEnrolled} not enrolled · ${tally.errors} errors`);
  log('DONE. Events reach the warehouse within a few minutes; then press Refresh on the experiment page in Flagsmith.');
  window.__simDone = { tally, run: RUN };
  document.title = 'DONE · simulator';
  $('#go').disabled = false;
}

function t() { return { exposed: 0, copied: 0, shared: 0, rated: 0, up: 0 }; }

async function visit(identifier, personas, tally) {
  const r = () => Math.random();
  let x = r(), persona = 'polisher';
  for (const [n, p] of Object.entries(personas)) { if ((x -= p.share) < 0) { persona = n; break; } }

  const fs = createFlagsmithInstance();
  await fs.init({ environmentID: ENV, identity: identifier, traits: { simulated: true, persona }, enableEvents: true, ...(import.meta.env.VITE_FLAGSMITH_API_URL ? { api: import.meta.env.VITE_FLAGSMITH_API_URL } : {}), ...(import.meta.env.VITE_FLAGSMITH_EVENTS_URL ? { eventProcessorConfig: { eventsApiUrl: import.meta.env.VITE_FLAGSMITH_EVENTS_URL } } : {}) });
  const flag = fs.getAllFlags()[FLAG];
  const variant = flag?.enabled && flag.value === 'roast_first' ? 'roast_first' : 'fixes_first';
  const send = (e, v) => fs.trackEvent(e, v === undefined ? {} : { value: v });

  if (r() >= P_ANALYZE) { tally.bounced++; await fs.close(5000); return; }
  send('repo_analyzed');
  if (!flag?.experiment?.inExperiment) { tally.notEnrolled++; await fs.close(5000); return; }
  fs.trackExposureEvent(FLAG, { value: flag.variant ?? variant, metadata: { experiment_id: flag.experiment.id } });

  const b = personas[persona][variant], s = tally[variant];
  s.exposed++;
  if (r() < b.copy) { send('fix_copied'); s.copied++; }
  if (r() < b.share) { send('report_shared'); s.shared++; }
  if (r() < b.rate) { const up = r() < b.up ? 1 : 0; send('report_rated', up); s.rated++; s.up += up; }
  if (r() < b.again) send('repo_analyzed');
  await fs.close(5000);
}
