# Demo video script (about 3 minutes)

Judging: **Use of Flagsmith · Impact · Creativity · Demo video**. Track 01 also wants a **clear hypothesis, versions behind a flag, a metric from real events, and results you can explain.** The script covers each one, in that order.

| Time | On screen | Say |
|---|---|---|
| 0:00–0:15 | Hero page | "Judges spend seconds on your repo, and most READMEs are missing a screenshot, a demo link or install steps. Roast My README fixes that in 10 seconds." |
| 0:15–0:40 | Check a real repo; score animates; click *Copy fix* | "Paste a repo. You get a judge-ready score and a fix for every gap, written for your project. Copy, paste, done." |
| 0:40–1:05 | `?preview=fixes_first` and `?preview=roast_first` side by side | "The question we tested: does **roasting** developers make them fix their README more than a polite checklist? Hypothesis: the roast lifts fix adoption by at least 15%, without hurting how helpful people rate it." |
| 1:05–1:35 | Flagsmith: the `result_tone` flag, the metrics, the experiment setup | "One multivariate flag, `result_tone`, 50/50. Primary metric: `fix_copied`, which fires within seconds. Guardrail: the 👍/👎 helpfulness rating, so the roast can't win by annoying people." |
| 1:35–1:55 | `src/experiment.js` | "The exposure is recorded only when the report is actually on screen, using `trackExposureEvent`. Visitors who never check a repo never see either tone, so they aren't counted." |
| 1:55–2:35 | Flagsmith results page: Development (simulated), then Production (real) | "In a separate environment we simulated 6,000 visitors with three personas and planted a +16% effect. Flagsmith found [X]% at [Y]% win probability. But look at the guardrail: helpfulness dropped, because the 'sensitive' persona hated being roasted. In Production, with real visitors from the hackathon community: [real numbers, honestly stated]." |
| 2:35–2:50 | Change the flag rollout to the winner | "Decision: [roll out roast / keep checklist / roast only for…], straight from the same flag. No deploy." |
| 2:50–3:00 | URL | "Check your own README before you submit: [URL]." |

If the real-traffic result is inconclusive, say so, and give the numbers against the 760-per-version target. Saying that clearly is a strength, not a weakness.

**Recording tips:** 1280×800 window, browser zoom at 110%, hide the bookmarks bar. Use the `?preview=` links for the side-by-side so the demo doesn't pollute the data.

---

# Getting real traffic before Sunday

Every participant has to submit a repo this weekend. Lead with what they get:

**Discord (WeMakeDevs / Flagsmith hackathon channels)**
> Before you submit: I built a free tool that checks if your README is judge-ready (demo link, screenshots, setup steps, and so on) and writes the missing sections for your repo. Takes 10 seconds: [URL]
> (It's also my Track 01 entry: the report tone is a live Flagsmith A/B test 👀)

**X / Twitter**
> Hackathon judges spend ~10 seconds on your README.
> I built a tool that scores yours and writes the fixes 🔥
> [URL]
> Built with @flagsmith Experimentation for @WeMakeDevs #ToggleWars

**LinkedIn:** the same message, plus a screenshot of your own repo's report.

Also post in college coding groups, dev WhatsApp/Telegram groups, and r/webdev's showoff thread if allowed. Post early: real traffic needs hours to build up.
