// The two voices of the experiment. This file is the treatment:
//   fixes_first -> neutral, plain-English checklist voice (control)
//   roast_first -> sarcastic Gen Z roast voice (treatment)
// Both voices react to the same interactions; only the words change.

const pick = (list, seed) => list[Math.abs(seed) % list.length];

export function hash(s) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

// ---------- roast (Gen Z) ----------

const ROASTS = {
  title: ['no title?? we\'re just vibing anonymously now? 💀', 'not you making the judges guess the project name 😭'],
  pitch: ['read the intro twice and still don\'t know what it does. that\'s a you problem bestie', 'the intro is giving mystery novel and the judges did NOT sign up for plot twists'],
  visual: ['zero screenshots. "trust me it works" is not a demo, babe 😭', 'no pics = didn\'t happen. that\'s literally the rule 📸'],
  demo: ['no live demo?? you really expect judges to npm install your whole life story 💀', 'no demo link is a red flag fr fr 🚩'],
  install: ['no setup steps. running this is a side quest with no map 🗺️', 'the getting started section said 🚶 and left'],
  usage: ['features section is MIA. we\'re supposed to just… guess? 🤨', 'no usage docs is giving IKEA furniture with no manual'],
  code: ['not a single code block in a CODE repo. iconic, honestly', 'zero code examples. all talk, no console.log 🙄'],
  stack: ['tech stack: unknown. could be React, could be three hamsters on a wheel 🐹', 'built with: vibes ✨ (bestie list the actual stack)'],
  structure: ['this README is one big scroll of feelings. headings exist bestie', 'fewer than 4 headings. it\'s giving wall-of-text era 🧱'],
  length_short: ['{w} words?? my texts to my situationship are longer 💀', '{w} words. that\'s not a README, that\'s a tweet'],
  length_long: ['this README has more lore than a Marvel movie. trim it 🎬', 'scrolled for a whole minute, still in the intro. respectfully, no'],
  license: ['no license = nobody can legally touch this. not even the judges 💀', 'unlicensed code is giving "look but don\'t touch" museum energy 🖼️'],
  contributing: ['no contributing guide. lone wolf behaviour 🐺', 'contributing section missing. it\'s giving "I work alone" 🕶️'],
  badges: ['zero badges. not even a "made with ❤️"? the bar was on the floor', 'no badges. credibility shields: down 📉'],
  alt: ['images with no alt text. accessibility left the group chat', 'your images are nameless. screen readers are crying rn 😢'],
  topics: ['no repo topics. even GitHub doesn\'t know what this is 😭', 'topics: none. discoverability: witness protection program 🕵️'],
};

export function roastLine(check, words, slug) {
  const key = check.id === 'length' ? (words < 150 ? 'length_short' : 'length_long') : check.id;
  return pick(ROASTS[key] || [check.roast], hash(slug + check.id)).replace('{w}', words);
}

export function roastHeadline(score, failed, slug) {
  const s = hash(slug);
  const top = failed[0]?.label.toLowerCase();
  if (score >= 90) return pick(['ok this README is giving main character. we tried to roast it and it said no 💅', 'annoyingly good. we had jokes ready and everything 😤'], s);
  if (score >= 70) return pick([`lowkey solid but you forgot the ${top}. it's giving "almost" 😭`, `so close to slaying. then it tripped over the ${top} 💀`], s);
  if (score >= 40) return pick(['this README is giving group project where nobody did their part 💀', 'it\'s giving "I\'ll write the docs after the deadline" 🫠'], s);
  return pick(['bestie this isn\'t a README, it\'s a cry for help 💀', 'the judges are gonna open this and immediately close the tab. no cap.'], s);
}

const ROAST_ADD = ['ok we\'re cooking 🔥', 'no cap, that\'s better', '+{pts}. slay. 💅', 'character development fr', 'the glow-up is real ✨', 'judges might actually read this now 👀', 'W move.', 'that\'s giving effort. love that for you'];
const ROAST_REMOVE = ['why\'d you take that out 😭', 'backsliding era?', 'ok… bold choice 🤨', 'the audacity.'];

// ---------- checklist (neutral) ----------

export function checklistHeadline(score, failed) {
  const potential = Math.min(100, score + failed.reduce((s, c) => s + c.weight, 0));
  if (!failed.length) return 'Every check passes. This README is judge-ready.';
  const n = Math.min(failed.length, 3);
  const quick = score + failed.slice(0, n).reduce((s, c) => s + c.weight, 0);
  return `${failed.length} fix${failed.length === 1 ? '' : 'es'} to reach ${potential}. The top ${n} alone get you to ${quick}.`;
}

// ---------- reactions to builder interactions ----------

let turn = 0;
export function reaction(variant, { added, check, projected }) {
  turn++;
  if (variant === 'roast_first') {
    if (projected >= 100) return '100?? it\'s giving valedictorian. go submit 🏆';
    if (!added) return pick(ROAST_REMOVE, turn);
    if (projected >= 90) return pick(['ok main character energy unlocked 💅', 'the judges are gonna be SO confused (positive) 🤯'], turn);
    return pick(ROAST_ADD, turn).replace('{pts}', check?.weight ?? '');
  }
  if (projected >= 100) return 'All fixes selected: 100/100.';
  if (!check) return added ? 'All fixes selected.' : 'Selection cleared.';
  return added ? `${check.label} added: +${check.weight} points.` : `${check.label} removed.`;
}

export function copiedToast(variant, n) {
  return variant === 'roast_first'
    ? pick([`copied ${n}. now go paste it before you get distracted 💀`, `${n} fix${n === 1 ? '' : 'es'} copied. main character arc starts now ✨`], n)
    : `Copied ${n} fix${n === 1 ? '' : 'es'}. Paste them into your README.md.`;
}

export function noReadmeHeadline(variant) {
  return variant === 'roast_first'
    ? 'no README at all?? the judges will be reading… the file tree? 💀'
    : 'This repo has no README yet. Start with the fixes below.';
}
