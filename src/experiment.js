// Everything Flagsmith lives in this file.
//
// Flag:  result_tone  (multivariate)
//   control value  -> "fixes_first"  report opens with a neutral checklist
//   variation      -> "roast_first"  report opens with a roast, then the same fixes
//
// Exposure is DEFERRED: the flag is evaluated on page load, but the exposure is
// recorded only when a report is actually rendered, because that's the moment
// the visitor sees the difference. Visitors who never analyse a repo never
// see either tone, so they aren't enrolled and don't dilute the result.
//
// Events (names must match your Flagsmith metrics exactly):
//   fix_copied       PRIMARY    Occurrence, higher is better
//   report_shared    secondary  Occurrence, higher is better
//   report_rated     guardrail  Mean of value (1 = 👍, 0 = 👎), higher is better
//   repo_analyzed    secondary  Count (repeat use after first report)

import flagsmith from '@flagsmith/flagsmith';

export const FLAG = 'result_tone';
export const VARIANTS = ['fixes_first', 'roast_first'];
const ID_KEY = 'rmr_anon_id';

const ENV_KEY = import.meta.env.VITE_FLAGSMITH_ENV_KEY;
const API_URL = import.meta.env.VITE_FLAGSMITH_API_URL;
const EVENTS_URL = import.meta.env.VITE_FLAGSMITH_EVENTS_URL;

const state = { variant: 'fixes_first', source: 'default', tracking: false, enrolled: false, exposed: false, flag: null };

function anonId() {
  let id = null;
  try { id = localStorage.getItem(ID_KEY); } catch {}
  if (!id) {
    id = 'anon_' + (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
    try { localStorage.setItem(ID_KEY, id); } catch {}
  }
  return id;
}

/**
 * Evaluate the flag WITHOUT recording an exposure.
 * `?preview=roast_first` / `?preview=fixes_first` forces a tone with tracking OFF.
 */
export async function resolveVariant() {
  const preview = new URLSearchParams(location.search).get('preview');
  if (preview && VARIANTS.includes(preview)) {
    Object.assign(state, { variant: preview, source: 'preview' });
    return { ...state };
  }
  if (!ENV_KEY) {
    console.warn('[roast-my-readme] VITE_FLAGSMITH_ENV_KEY not set: showing control, not tracking.');
    return { ...state };
  }
  try {
    await withTimeout(flagsmith.init({
      environmentID: ENV_KEY,
      identity: anonId(),
      enableEvents: true,
      ...(API_URL ? { api: API_URL } : {}),
      ...(EVENTS_URL ? { eventProcessorConfig: { eventsApiUrl: EVENTS_URL } } : {}),
    }), 3500);
    const flag = flagsmith.getAllFlags()[FLAG]; // evaluate only, no exposure yet
    const value = flag?.enabled ? String(flag.value ?? '') : '';
    Object.assign(state, {
      flag,
      variant: VARIANTS.includes(value) ? value : 'fixes_first',
      source: 'flagsmith',
      tracking: flagsmith.eventsEnabled,
      enrolled: !!flag?.experiment?.inExperiment,
    });
  } catch (e) {
    console.warn('[roast-my-readme] Flagsmith unavailable, using control.', e);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  addEventListener('pagehide', flush);
  return { ...state };
}

/** Call at the moment a report is shown. Records the exposure once, for enrolled identities only. */
export function recordExposure() {
  if (state.exposed || !state.tracking || !state.enrolled) return;
  state.exposed = true;
  flagsmith.trackExposureEvent(FLAG, {
    value: state.flag?.variant ?? state.variant,
    metadata: state.flag?.experiment ? { experiment_id: state.flag.experiment.id } : undefined,
  });
  flush();
}

export function track(event, value) {
  if (!state.tracking) {
    if (state.source === 'preview') console.debug('[preview, not tracked]', event, value ?? '');
    return;
  }
  flagsmith.trackEvent(event, value === undefined ? {} : { value });
}

export function flush() {
  if (state.tracking) flagsmith.flushEvents().catch(() => {});
}

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}
