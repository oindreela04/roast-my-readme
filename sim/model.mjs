// Shared behaviour model (planted ground truth) for the Node and browser simulators.

// Chance a visitor analyses a repo at all (sees a report). The others bounce
// before seeing either tone: no exposure, so they don't dilute the result.
export const P_ANALYZE = 0.7;

// ---------------------------------------------------------------------------
// Personas: the planted ground truth, per tone.
//   copy:  P(copies at least one fix)            -> fix_copied (PRIMARY)
//   share: P(shares the report)                  -> report_shared
//   rate:  P(leaves a rating)
//   up:    P(rating is 👍 | rated)               -> report_rated (GUARDRAIL)
//   again: P(analyses a second repo)             -> repo_analyzed
// ---------------------------------------------------------------------------
export const PERSONAS = {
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

export function applyAA(personas) {
  for (const p of Object.values(personas)) p.roast_first = { ...p.fixes_first };
}
