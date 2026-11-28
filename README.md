# 🔥 Roast My README

![License](https://img.shields.io/badge/license-MIT-blue) ![Flagsmith](https://img.shields.io/badge/A%2FB%20tested%20with-Flagsmith-e8492b) [![Demo](https://img.shields.io/badge/demo-live-brightgreen)](https://roast-my-readme-ashen.vercel.app)

**Is your repo judge-ready? Paste a GitHub repo and get a score plus copy-paste fixes written for your project, in 10 seconds.**

Behind it, a real A/B test run with **Flagsmith Experimentation** asks one question:

> **Does roasting developers get them to fix their README more than a polite checklist does?**

🔗 **Live app:** https://roast-my-readme-ashen.vercel.app  ·  Built for *Toggle Wars: The Flagsmith Experimentation Hackathon*, Track 01 "Test Something Real".

![Roast My README: the interactive roast version](docs/interactive-roast.jpg)

![Roast tone vs checklist tone](docs/screenshot.png)

---

## The problem

Reviewers (hackathon judges, hiring managers, would-be contributors) decide about a repo in seconds, and most of that decision is the README. Most READMEs are missing the same things: a screenshot, a live demo link, install steps, a license. Roast My README checks 15 things reviewers look for, scores the repo out of 100 by how much each one matters, and writes a ready-to-paste fix for every gap, using your repo's name and URL.

Everything runs in the browser. Public repos are read through the GitHub API; private ones can be pasted in. Nothing is stored.

## Features

- **Judge-Ready Score:** 15 weighted checks (screenshot, live demo, install steps, usage, license and more), scored out of 100
- **Fixes written for your repo:** every gap comes with a ready-to-paste Markdown section that uses your repo's name and URL
- **Copy all fixes:** one click, paste into README.md, done
- **Private repos too:** paste the README text instead; it never leaves the browser
- **Share your score:** deep links (`?repo=owner/name`) open straight to a report

## Built with

- **Frontend:** vanilla JavaScript + [Vite](https://vitejs.dev), no framework
- **Feature flags & experimentation:** [Flagsmith](https://flagsmith.com) JS SDK 12.6 (`enableEvents`, `trackExposureEvent`, `trackEvent`) with Flagsmith's managed warehouse and Bayesian results
- **Data:** GitHub REST API, called from the browser
- **Simulation:** Node.js + the Flagsmith isomorphic SDK

---

## The experiment

### Hypothesis

> **If we open the report with a playful roast instead of a neutral checklist, the share of visitors who copy at least one fix will rise by at least 15%, because humour holds attention long enough for people to reach the fixes. And it will do this without lowering how helpful people rate the report.**

The guardrail clause matters. A roast could just as easily *sting*: people checking their own project might feel mocked and leave. The experiment has to be able to show that, too.

### Versions behind one flag

Multivariate flag **`result_tone`**:

| | Value | What the visitor sees |
|---|---|---|
| **Control** | `control` (checklist) | Headline: "11 fixes to reach 100. The top 3 alone get you to 61." Each card is titled with the check name. |
| **Treatment** | `roast_first` | Headline: "This isn't a README, it's a cry for help." Each card opens with a roast line, then the check name. |

The roast voice is sarcastic Gen Z ("no demo link is a red flag fr fr 🚩"). The checklist voice is plain English ("Live demo link added: +12 points.").

**Everything else is identical:** the score, the checks, their order, the fix snippets, and all the interactive parts:
- the animated scan
- the **README builder** (tap + on a fix, and the dial's ghost arc and the sticky bar show your projected score)
- the live **preview** with Preview / Markdown tabs
- confetti at 100

Only the voice changes, including the little reaction bubble that answers each tap. Any difference in results comes from tone. All tone-specific text lives in [`src/voice.js`](src/voice.js).

### Metrics (all real events from the app)

| Role | Metric | Event | Aggregation | Direction |
|---|---|---|---|---|
| **Primary** | Fix adoption | `fix_copied` | Occurrence | ↑ Higher is better |
| Secondary | Shares | `report_shared` | Occurrence | ↑ |
| Secondary | Repeat use | `repo_analyzed` | Count | ↑ |
| **Guardrail** | Helpfulness (👍 = 1, 👎 = 0) | `report_rated` | Mean | Must not decrease |

**Why `fix_copied`:** it is the action the tool exists for, and it fires early. Most copies happen within 30 seconds of the report appearing, which suits a 4-day test window.

### Exposure is recorded where the difference is seen

The flag is evaluated on page load *without* recording an exposure (`getAllFlags()`). The exposure is recorded with `trackExposureEvent` **only when a report is rendered**, because that's the first moment the two versions differ. About 30% of visitors leave without checking a repo. They never see either tone, so counting them would only dilute the result.

```js
// on load: evaluate only
const flag = flagsmith.getAllFlags().result_tone;

// when the report is on screen: record the exposure (enrolled identities only)
if (flag?.experiment?.inExperiment) {
  flagsmith.trackExposureEvent('result_tone', { value: flag.variant });
}

// conversions
flagsmith.trackEvent('fix_copied');
flagsmith.trackEvent('report_rated', { value: 1 });
```

All Flagsmith code is in [`src/experiment.js`](src/experiment.js). Visitors get a persistent anonymous ID (`anon_<uuid>` in localStorage), so bucketing is stable across reloads.

### Sizing and allocation

- **Allocation:** 100% of traffic, split 50/50. Four days is short, so every visitor counts.
- **Sample size:** with a ~35% baseline, detecting +20% needs about **760 exposed visitors per version**, and +15% needs about **1,150** (fixed-horizon, α = 0.05, power 0.8). Flagsmith's Bayesian engine reports win probability continuously, but these are the honest targets before calling a result.
- **Stopping rule:** call it when the primary metric's win probability is ≥ 95% **and** the guardrail is not credibly worse, or at the deadline, reporting whatever the data says.

---

## Live setup

| | |
|---|---|
| App | https://roast-my-readme-ashen.vercel.app (Production environment) |
| Flagsmith project | *Roast My README*, flag `result_tone` (control `control`, variation `roast_first` with key `roast_first`) |
| Experiments | **Production:** "Roast vs checklist tone (real visitors)". **Development:** "Roast vs checklist tone (simulated traffic)". Both run at 100% rollout, 50/50, with *Fix adoption* as the primary metric. |
| Warehouse | Flagsmith managed warehouse, connected in both environments |
| Simulator | `/simulate.html?env=<Development key>` runs the persona simulator in the browser, through the real SDK. It refuses the Production key. |

The current Flagsmith wizard attaches one primary metric per experiment. *Shares*, *Repeat use* and *Helpfulness* exist as metrics, and their events are recorded for every exposure.

## Simulated traffic, with a planted effect and an A/A check

[`sim/simulate.mjs`](sim/simulate.mjs) sends **real Flagsmith identities** through the same SDK calls as the browser: identify → `getAllFlags` → `trackExposureEvent` when the report is "shown" → `trackEvent`. Flagsmith does the bucketing. Only the behaviour is simulated, using three personas:

| Persona | Share | Copies a fix (checklist → roast) | 👍 rate (checklist → roast) | Story |
|---|---|---|---|---|
| Polisher | 40% | 55% → 52% | 85% → 75% | About to submit; wants fixes; tone barely matters |
| Browser | 45% | 18% → 36% | 70% → 82% | Clicked a link out of curiosity; the roast hooks them |
| Sensitive | 15% | 40% → 32% | 80% → 45% | Checking their own project; the roast stings |

**Planted truth:** `fix_copied` 36.1% → 41.8% (**+15.8%**), shares 3.3% → 9.2%, and the guardrail 👍 rate **dips** from 78.6% to 72.4%. This is deliberately not a clean win. The result should show the trade-off a real team would face.

In local runs of 6,000 visitors, the simulator measures +13% to +19% at ≥ 99.9% win probability. An A/A run (no planted effect) stays inconclusive, as it should.

```bash
# Real Flagsmith (use the Development environment so real visitors stay separate)
FLAGSMITH_ENV_KEY=<development key> npm run simulate -- --users 6000 --duration-min 240

npm run simulate -- --aa --users 4000     # A/A: no effect planted
npm run simulate -- --dry --users 6000    # offline, local bucketing
```

Simulated identities are named `sim_<run>_<n>` and carry the traits `simulated=true` and `persona=<name>`.

**Two environments, two stories:** *Development* runs the simulator and proves the pipeline recovers a known effect. *Production* gets only real visitors from sharing the app. Both results go in the submission.

---

## Results

Simulated run, as computed by Flagsmith on 28 Nov 2026 (13:52 UTC):

![Flagsmith results for the simulated run](docs/flagsmith-results.jpg)

Exposure counts in Flagsmith (2,036 / 2,121) match what the simulator sent exactly. 1,843 visitors bounced before seeing a report and were correctly never enrolled. The measured lift (+14.2%) sits inside its credible interval around the planted +15.8%.

The Production experiment collects real visitors from the live app and is still running.

| Environment | Exposures (checklist / roast) | `fix_copied` | Win probability | Guardrail 👍 | Decision |
|---|---|---|---|---|---|
| Development (6,000 simulated visitors, planted +15.8%) | 2,036 / 2,121 | 35.2% → 40.2%, **+14.2%** (95% CI 5.2% to 23.2%) | **> 99%** roast_first | 78.4% → 71.7% 👍 (dips, as planted) | Pipeline validated: Flagsmith recovered the planted effect |
| Production (real visitors) | collecting | | | | Running |

**What we learned:** the roast moves people to act (+14% fix adoption, about 3× the shares), but it costs some goodwill: the 👍 rate dips because some people dislike being roasted.
**Next step:** roll out `roast_first` from the same `result_tone` flag (no deploy needed) once the real-visitor experiment agrees, and keep watching the helpfulness guardrail.

---

## Run it

```bash
npm install
cp .env.example .env.local   # add your client-side environment key
npm run dev
```

| Variable | Purpose |
|---|---|
| `VITE_FLAGSMITH_ENV_KEY` | Client-side environment key (required for the experiment) |
| `VITE_REPO_URL` | Optional "How this works" link in the header |
| `VITE_FLAGSMITH_API_URL`, `VITE_FLAGSMITH_EVENTS_URL`, `VITE_GITHUB_API` | Optional: self-hosted Flagsmith, or the local mock |

`?preview=roast_first` or `?preview=fixes_first` forces a tone with **tracking off**, for screenshots and demos. `?repo=owner/name` deep-links straight to a report (used by the Share button).

**Deploy:** any static host. Build command `npm run build`, output folder `dist`. Set `VITE_FLAGSMITH_ENV_KEY` in the host's environment variables.

### Flagsmith setup: one script

[`scripts/setup-flagsmith.sh`](scripts/setup-flagsmith.sh) follows Flagsmith's [Set Up with a Coding Agent](https://docs.flagsmith.com/experimentation/set-up-with-a-coding-agent) guide using the Flagsmith CLI v2. It creates the flag (with a **keyed** variation, which exposures require), all four metrics and the experiment, including the guardrail. Re-running it is safe.

```bash
curl -fsSL https://get.flagsmith.com | sh        # or: npm i -g @flagsmith/cli
flagsmith login
flagsmith init --create-project "Roast My README"
flagsmith environment list                        # note the Production + Development keys
# In the dashboard: Experiments → connect the Flagsmith managed warehouse (each environment)

./scripts/setup-flagsmith.sh setup   <PRODUCTION_KEY>
./scripts/setup-flagsmith.sh setup   <DEVELOPMENT_KEY>   # used for simulated traffic
# deploy the app with VITE_FLAGSMITH_ENV_KEY=<PRODUCTION_KEY>, then:
./scripts/setup-flagsmith.sh start   <PRODUCTION_KEY>
./scripts/setup-flagsmith.sh start   <DEVELOPMENT_KEY>
FLAGSMITH_ENV_KEY=<DEVELOPMENT_KEY> npm run simulate -- --users 6000 --duration-min 240
./scripts/setup-flagsmith.sh results <PRODUCTION_KEY>    # any time (refresh: once per 5 min)
```

The flag's control value is `control`, and the app renders the checklist tone for it. The variation value and key are `roast_first`.

### Flagsmith setup: by hand in the dashboard

1. **Warehouse:** connect the Flagsmith managed warehouse (once per environment).
2. **Flag:** create `result_tone`, enabled, with control value `control`. Add one variation with value `roast_first` and **key** `roast_first`; a variation without a key records no exposures.
3. **Metrics:**
   - *Fix adoption*: Occurrence, higher is better, event `fix_copied`.
   - *Shares*: Occurrence, higher is better, event `report_shared`.
   - *Repeat use*: Count, higher is better, event `repo_analyzed`.
   - *Helpfulness*: Mean, higher is better, event `report_rated`.
4. **Experiment:** flag `result_tone`, 100% rollout, 50/50 split. Primary: *Fix adoption* (expected to increase). Guardrail: *Helpfulness* (expected to not decrease). Secondary: *Shares*, *Repeat use*. Paste the hypothesis above, then launch.
5. Check a repo in a private window, then confirm the exposure appears in the experiment's Exposures panel.

### Local end-to-end test, no Flagsmith account needed

```bash
node sim/mock-flagsmith.mjs   # mock flags, events and GitHub APIs on :8787
VITE_FLAGSMITH_ENV_KEY=test VITE_FLAGSMITH_API_URL=http://localhost:8787/api/v1/ \
VITE_FLAGSMITH_EVENTS_URL=http://localhost:8787/ VITE_GITHUB_API=http://localhost:8787/gh npm run dev
# every event the SDK sends is written to /tmp/mock-events.json
```

---

## Project layout

```
src/experiment.js     all Flagsmith code: identity, flag, deferred exposure, events, flushing
src/analyzer.js       15 weighted README checks, with roast lines and per-repo fixes
src/main.js           UI: GitHub fetch, report rendering, copy/share/rate events
src/style.css
sim/simulate.mjs      persona-based traffic simulator (live / dry / A/A)
sim/mock-flagsmith.mjs local mock of the Flagsmith flags + events APIs and the GitHub API
```

## Contributing

PRs welcome, especially new README checks: add one to `src/analyzer.js` with a weight, a reason, a roast line and a fix. Run `npm run build` before submitting.

## License

MIT. See [LICENSE](LICENSE).
