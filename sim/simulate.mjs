#!/usr/bin/env node
// Persona-based traffic simulator for the `result_tone` experiment.
//
// Every simulated visitor is a REAL Flagsmith identity going through the same
// SDK calls as the browser app:
//   init(identity) -> getAllFlags() (no exposure) -> [analyses a repo?]
//   -> trackExposureEvent at "report shown" -> trackEvent(...) -> close()
// Flagsmith does the bucketing. Only the behaviour is simulated.
//
// Behaviour comes from three personas whose odds differ by tone. That planted
// ground truth is printed at the start, so you can check that Flagsmith's
// results recover it. --aa plants no effect (an A/A test).
//
//   FLAGSMITH_ENV_KEY=... node sim/simulate.mjs --users 1500
//   FLAGSMITH_ENV_KEY=... node sim/simulate.mjs --users 1500 --duration-min 180
//   node sim/simulate.mjs --aa --users 1000
//   node sim/simulate.mjs --dry --users 5000      # offline, local bucketing
//
// Identities are named sim_<run>_<n> and carry traits simulated=true and
// persona=<name>, so they're easy to tell apart from real visitors.

import { createHash, randomUUID } from 'node:crypto';

const args = parseArgs(process.argv.slice(2));
const USERS = +(args.users ?? 1000);
const CONCURRENCY = +(args.concurrency ?? 8);
const DURATION_MIN = +(args['duration-min'] ?? 0);
const AA = !!args.aa;
const DRY = !!args.dry;
const ENV_KEY = args.env || process.env.FLAGSMITH_ENV_KEY;
const API = args.api || process.env.FLAGSMITH_API_URL;
const EVENTS_API = args['events-api'] || process.env.FLAGSMITH_EVENTS_URL;
const RUN = args.run || randomUUID().slice(0, 6);
const FLAG = 'result_tone';
let seed = hashInt(String(args.seed ?? RUN));

// Chance a visitor analyses a repo at all (sees a report). The others bounce
// before seeing either tone: no exposure, so they don't dilute the result.
const P_ANALYZE = 0.7;

// ---------------------------------------------------------------------------
// Personas: the planted ground truth, per tone.
//   copy:  P(copies at least one fix)            -> fix_copied (PRIMARY)
//   share: P(shares the report)                  -> report_shared
//   rate:  P(leaves a rating)
//   up:    P(rating is 👍 | rated)               -> report_rated (GUARDRAIL)
//   again: P(analyses a second repo)             -> repo_analyzed
// ---------------------------------------------------------------------------
const PERSONAS = {
  polisher: { // about to submit; wants the fixes, tone barely matters
    share: 0.40,
    fixes_first: { copy: 0.55, share: 0.03, rate: 0.35, up: 0.85, again: 0.20 },
    roast_first: { copy: 0.52, share: 0.06, rate: 0.35, up: 0.75, again: 0.22 },
  },
  browser: { // clicked a link out of curiosity; the roast hooks them
    share: 0.45,
    fixes_first: { copy: 0.18, share: 0.04, rate: 0.25, up: 0.70, again: 0.25 },
    roast_first: { copy: 0.36, share: 0.14, rate: 0.30, up: 0.82, again: 0.40 },
  },
  sensitive: { // checking their own baby; the roast stings
    share: 0.15,
    fixes_first: { copy: 0.40, share: 0.02, rate: 0.30, up: 0.80, again: 0.10 },
    roast_first: { copy: 0.32, share: 0.03, rate: 0.40, up: 0.45, again: 0.08 },
  },
};
if (AA) for (const p of Object.values(PERSONAS)) p.roast_first = { ...p.fixes_first };

const expected = (variant, key) => Object.values(PERSONAS).reduce((s, p) => s + p.share * p[variant][key], 0);
const expectedUp = (variant) => {
  const rated = Object.values(PERSONAS).reduce((s, p) => s + p.share * p[variant].rate, 0);
  return Object.values(PERSONAS).reduce((s, p) => s + p.share * p[variant].rate * p[variant].up, 0) / rated;
};

const blankTally = () => ({ exposed: 0, copied: 0, shared: 0, rated: 0, up: 0, again: 0 });
const tally = { fixes_first: blankTally(), roast_first: blankTally(), bounced: 0, notEnrolled: 0, errors: 0 };

async function main() {
  if (!DRY && !ENV_KEY) {
    console.error('Set FLAGSMITH_ENV_KEY (client-side environment key) or pass --env, or use --dry.');
    process.exit(1);
  }
  const f = (v) => (v * 100).toFixed(1) + '%';
  const cA = expected('fixes_first', 'copy'), cB = expected('roast_first', 'copy');
  console.log(`\nRoast My README simulator  run=${RUN}  users=${USERS}  mode=${DRY ? 'DRY (no network)' : 'LIVE'}${AA ? '  A/A' : ''}`);
  console.log('Planted truth (among visitors who see a report):');
  console.log(`  fix_copied      fixes_first ${f(cA)}  roast_first ${f(cB)}  (lift ${f(cB / cA - 1)})   <- primary`);
  console.log(`  report_shared   fixes_first ${f(expected('fixes_first', 'share'))}  roast_first ${f(expected('roast_first', 'share'))}`);
  console.log(`  👍 rate (mean)  fixes_first ${f(expectedUp('fixes_first'))}  roast_first ${f(expectedUp('roast_first'))}   <- guardrail\n`);

  let factory = null;
  if (!DRY) ({ createFlagsmithInstance: factory } = await import('@flagsmith/flagsmith/isomorphic'));

  const gap = DURATION_MIN > 0 ? (DURATION_MIN * 60_000) / USERS : 0;
  let next = 0, done = 0;
  const started = Date.now();
  async function worker() {
    while (next < USERS) {
      const i = next++;
      if (gap) { const wait = started + i * gap - Date.now(); if (wait > 0) await sleep(wait); }
      try { await visit(i, factory); } catch (e) { tally.errors++; if (tally.errors <= 3) console.error('visit failed:', e.message); }
      done++;
      if (process.stdout.isTTY && (done % 50 === 0 || done === USERS)) process.stdout.write(`\r  ${done}/${USERS} visitors`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, USERS) }, worker));
  if (process.stdout.isTTY) console.log('\n');
  report();
}

async function visit(i, factory) {
  const identifier = `sim_${RUN}_${String(i).padStart(5, '0')}`;
  const persona = pickPersona();
  let variant, fs = null, flag = null;

  if (DRY) {
    variant = hashInt(`${FLAG}:${identifier}`) % 2 === 0 ? 'fixes_first' : 'roast_first';
  } else {
    fs = factory();
    await fs.init({
      environmentID: ENV_KEY,
      identity: identifier,
      traits: { simulated: true, persona },
      enableEvents: true,
      ...(API ? { api: API } : {}),
      ...(EVENTS_API ? { eventProcessorConfig: { eventsApiUrl: EVENTS_API } } : {}),
    });
    flag = fs.getAllFlags()[FLAG]; // evaluate only, like the app
    variant = flag?.enabled && flag.value === 'roast_first' ? 'roast_first' : 'fixes_first';
  }

  const send = (event, value) => { if (fs) fs.trackEvent(event, value === undefined ? {} : { value }); };

  if (rand() >= P_ANALYZE) { tally.bounced++; if (fs) await fs.close(5000); return; }
  send('repo_analyzed');

  // The report is on screen: record the exposure (enrolled identities only).
  if (fs) {
    if (!flag?.experiment?.inExperiment) { tally.notEnrolled++; await fs.close(5000); return; }
    fs.trackExposureEvent(FLAG, { value: flag.variant ?? variant, metadata: { experiment_id: flag.experiment.id } });
  }

  const b = PERSONAS[persona][variant];
  const t = tally[variant];
  t.exposed++;
  if (rand() < b.copy) { send('fix_copied'); t.copied++; }
  if (rand() < b.share) { send('report_shared'); t.shared++; }
  if (rand() < b.rate) { const up = rand() < b.up ? 1 : 0; send('report_rated', up); t.rated++; t.up += up; }
  if (rand() < b.again) { send('repo_analyzed'); t.again++; }

  if (fs) await fs.close(5000); // flushes buffered events
}

function report() {
  const pc = (n, d) => (d ? ((n / d) * 100).toFixed(1) + '%' : '–');
  console.log('  tone          exposed  fix_copied   shared   👍 mean   rated');
  for (const k of ['fixes_first', 'roast_first']) {
    const t = tally[k];
    console.log(`  ${k.padEnd(12)} ${String(t.exposed).padStart(8)} ${pc(t.copied, t.exposed).padStart(11)} ${pc(t.shared, t.exposed).padStart(8)} ${pc(t.up, t.rated).padStart(9)} ${String(t.rated).padStart(7)}`);
  }
  console.log(`\n  ${tally.bounced} visitors left before seeing a report (never exposed, so they don't dilute the test).`);
  if (tally.notEnrolled) console.log(`  ${tally.notEnrolled} were outside the experiment rollout.`);
  if (tally.errors) console.log(`  ${tally.errors} visits failed.`);

  const A = tally.fixes_first, B = tally.roast_first;
  if (A.exposed && B.exposed) {
    const p = winProbability(A.copied, A.exposed, B.copied, B.exposed);
    console.log(`\n  Local check, fix_copied: roast_first vs fixes_first  lift ${(((B.copied / B.exposed) / (A.copied / A.exposed) - 1) * 100).toFixed(1)}%  P(roast wins) ≈ ${(p * 100).toFixed(1)}%`);
    if (A.rated && B.rated) {
      const g = winProbability(A.up, A.rated, B.up, B.rated);
      console.log(`  Local check, guardrail 👍:  P(roast is better) ≈ ${(g * 100).toFixed(1)}%`);
    }
    console.log('  (Flagsmith computes the official result from its warehouse; this just sanity-checks what was sent.)\n');
  }
}

function winProbability(ca, na, cb, nb, draws = 40000) {
  let wins = 0;
  for (let i = 0; i < draws; i++) if (betaSample(1 + cb, 1 + nb - cb) > betaSample(1 + ca, 1 + na - ca)) wins++;
  return wins / draws;
}
function betaSample(a, b) { const x = gammaSample(a); return x / (x + gammaSample(b)); }
function gammaSample(k) {
  if (k < 1) return gammaSample(k + 1) * Math.pow(Math.random(), 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v;
    do { x = normal(); v = 1 + c * x; } while (v <= 0);
    v = v * v * v; const u = Math.random();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}
function normal() { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); }
function pickPersona() { let r = rand(); for (const [n, p] of Object.entries(PERSONAS)) if ((r -= p.share) < 0) return n; return 'polisher'; }
function rand() { // mulberry32, reproducible with --seed
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function hashInt(s) { return createHash('md5').update(s).digest().readUInt32BE(0); }
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function parseArgs(a) {
  const out = {};
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith('--')) continue;
    const k = a[i].slice(2);
    if (a[i + 1] && !a[i + 1].startsWith('--')) out[k] = a[++i]; else out[k] = true;
  }
  return out;
}

main().catch((e) => { console.error(e); process.exit(1); });
