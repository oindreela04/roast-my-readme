// README analysis: pure functions, no network. Each check has a weight
// (weights sum to 100), a plain reason, a roast line, and a copy-paste fix
// written for the specific repo.

const headings = (md) => [...md.matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) => m[1].trim());
const hasHeading = (md, re) => headings(md).some((h) => re.test(h)) || new RegExp(`<h[1-6][^>]*>[^<]*(${re.source})`, 'i').test(md);

function stripBadges(md) {
  return md.replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, '').replace(/!\[[^\]]*\]\([^)]*(shields\.io|badge)[^)]*\)/gi, '');
}

function images(md) {
  const clean = stripBadges(md);
  const mdImgs = [...clean.matchAll(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g)].map((m) => ({ alt: m[1].trim(), src: m[2] }));
  const htmlImgs = [...clean.matchAll(/<img\b[^>]*>/gi)].map((m) => {
    const tag = m[0];
    if (/shields\.io|badge/i.test(tag)) return null;
    return { alt: (tag.match(/alt=["']([^"']*)["']/i) || [])[1]?.trim() || '', src: (tag.match(/src=["']([^"']*)["']/i) || [])[1] || '' };
  }).filter(Boolean);
  const videos = /\.(gif|mp4|webm|mov)\b|user-attachments\/assets|youtube\.com|youtu\.be|loom\.com/i.test(clean) ? [{ alt: 'video', src: '' }] : [];
  return [...mdImgs, ...htmlImgs, ...videos];
}

function pitchParagraph(md) {
  const lines = stripBadges(md).split('\n').slice(0, 40);
  let buf = '';
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) { if (buf.length >= 40) break; buf = ''; continue; }
    if (/^#|^!\[|^<(img|p|div|h\d|a|br|picture|source)\b|^\[!\[|^---|^```|^\|/i.test(l)) { if (buf.length >= 40) break; continue; }
    buf += (buf ? ' ' : '') + l.replace(/^>\s*/, '');
  }
  return buf.length >= 40 ? buf : '';
}

const words = (md) => (md.replace(/```[\s\S]*?```/g, ' ').match(/[A-Za-z0-9][\w'-]*/g) || []).length;

export function prettyName(repo) {
  return repo.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function pick(list, seed) {
  return list[seed % list.length];
}

function hash(s) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/**
 * @param {{owner?: string, repo?: string, readme: string, meta?: object|null}} input
 */
export function analyze({ owner = 'you', repo = 'your-project', readme, meta = null }) {
  const md = readme || '';
  const name = prettyName(repo);
  const slug = `${owner}/${repo}`;
  const seed = hash(slug);
  const imgs = images(md);
  const homepage = meta?.homepage || '';
  const demoLink = homepage || (md.match(/https?:\/\/[^\s)"'>]*(vercel\.app|netlify\.app|onrender\.com|github\.io|pages\.dev|fly\.dev|railway\.app|herokuapp\.com|youtu\.be|youtube\.com|loom\.com)[^\s)"'>]*/i) || [])[0] || (/\b(live demo|demo)\b[^\n]*\]\(https?:/i.test(md) ? 'demo' : '');
  const w = words(md);
  const h2 = headings(md).length;
  const imagesWithoutAlt = imgs.filter((i) => i.alt === '' && i.src).length;

  const checks = [
    {
      id: 'title', label: 'Project title', weight: 5,
      pass: /^#\s+\S/m.test(md) || /<h1\b/i.test(md),
      why: 'The first thing a reviewer reads. Without it, the page has no anchor.',
      roast: ['No title. Bold strategy: making the judges guess what they are judging.', 'A README without a title is just a text file with ambitions.'],
      fix: `# ${name}`,
    },
    {
      id: 'pitch', label: 'One-line pitch', weight: 10,
      pass: !!pitchParagraph(md),
      why: 'Reviewers decide in about 10 seconds. One sentence on what it does and for whom does the selling.',
      roast: ['I read the top of this README twice and still don\'t know what it does. Neither will the judges.', 'Your intro is a mystery novel. Judges don\'t have time for plot twists.'],
      fix: `**${name}** helps [who] [do what] by [how it works], so they can [outcome].`,
    },
    {
      id: 'visual', label: 'Screenshot or GIF', weight: 12,
      pass: imgs.length > 0,
      why: 'One image proves the thing works faster than three paragraphs can.',
      roast: ['Zero screenshots. "Trust me, it works" is not a demo.', 'Not a single image. Are we sure this app has a UI, or is it purely theoretical?'],
      fix: `## Screenshots\n\n![${name} main screen](docs/screenshot.png)\n\n<!-- Tip: a 10-second GIF of the core flow beats any static image -->`,
    },
    {
      id: 'demo', label: 'Live demo link', weight: 12,
      pass: !!demoLink,
      why: 'Most reviewers will not clone your repo. A link they can click is the demo.',
      roast: ['No live demo. You expect judges to clone, install and debug your app? Brave.', 'No demo link. The judges will gladly "npm install" your project right after never.'],
      fix: `**🔗 Live demo:** https://${repo.toLowerCase()}.vercel.app\n**🎥 Video walkthrough:** https://youtu.be/your-video`,
    },
    {
      id: 'install', label: 'Install / getting started', weight: 12,
      pass: hasHeading(md, /install|setup|set up|getting started|get started|quick ?start|run(ning)? (it )?locally|development/i),
      why: 'Anyone who wants to run or review your code needs a path from clone to running.',
      roast: ['No install steps. Running this project is apparently a solo side quest.', 'Getting started section: missing. Getting confused section: thriving.'],
      fix: `## Getting started\n\n\`\`\`bash\ngit clone https://github.com/${slug}.git\ncd ${repo}\nnpm install\ncp .env.example .env   # add your keys\nnpm run dev\n\`\`\``,
    },
    {
      id: 'usage', label: 'Usage / features', weight: 8,
      pass: hasHeading(md, /usage|how to use|how it works|features|examples?|demo/i),
      why: 'Shows what someone can actually do with it, in order.',
      roast: ['No usage section. It\'s a tool with no instructions: IKEA, but for code.', 'Features: unlisted. Vibes: immaculate. Clarity: zero.'],
      fix: `## Features\n\n- **[Feature one]:** what it does and why it matters\n- **[Feature two]:** what it does and why it matters\n- **[Feature three]:** what it does and why it matters\n\n## How it works\n\n1. [Step one]\n2. [Step two]\n3. [Step three]`,
    },
    {
      id: 'code', label: 'Code example', weight: 6,
      pass: /```[\s\S]+?```/.test(md) || /<pre\b/i.test(md),
      why: 'A real snippet tells a developer more than any description.',
      roast: ['Not one code block. For a code repo, that\'s an interesting choice.', 'No code examples. The README is all talk and no `console.log`.'],
      fix: `## Example\n\n\`\`\`js\n// show the smallest useful thing someone can do with ${name}\n\`\`\``,
    },
    {
      id: 'stack', label: 'Tech stack', weight: 6,
      pass: hasHeading(md, /tech|stack|built with|technolog|tools|architecture/i),
      why: 'Judges score technical depth. Make the stack and the key integrations visible.',
      roast: ['No tech stack listed. Is it React? Rust? Hamsters on wheels? We may never know.', 'Built with: ¯\\_(ツ)_/¯'],
      fix: `## Built with\n\n- **Frontend:** [framework]\n- **Backend:** [runtime / API]\n- **Feature flags & experiments:** [Flagsmith](https://flagsmith.com)\n- **Hosting:** [Vercel / Netlify / Render]`,
    },
    {
      id: 'structure', label: 'Clear sections', weight: 5,
      pass: h2 >= 4,
      why: 'Headings let a reviewer skim straight to what they need.',
      roast: ['This README is one long scroll of feelings. Headings exist. Use them.', 'Fewer than four headings. This is less a README and more a READ-ONE-BLOB.'],
      fix: `## About\n## Features\n## Getting started\n## Built with\n## License`,
    },
    {
      id: 'length', label: 'Right length', weight: 5,
      pass: w >= 150 && w <= 5000,
      why: w < 150 ? `Only ${w} words. That's too thin to judge.` : `${w.toLocaleString('en-US')} words. Reviewers will skim; move details into /docs.`,
      roast: w < 150 ? [`${w} words. My grocery list has more detail.`, `${w} words. That's not a README, that's a tweet with a .md extension.`] : ['This README is longer than some novels. Judges have other repos to read, you know.', 'Scrolled for a minute and I\'m still in the intro. Trim it.'],
      fix: w < 150 ? `<!-- Aim for 300–1,500 words: what it is, why it exists, how to run it, how it works. -->` : `<!-- Move deep-dive content to docs/ and link it:\n     See the [architecture notes](docs/architecture.md). -->`,
    },
    {
      id: 'license', label: 'License', weight: 7,
      pass: !!meta?.license || hasHeading(md, /licen[cs]e/i),
      why: 'No license means nobody can legally reuse your code. Open-source judges notice.',
      roast: ['No license. Technically, nobody is allowed to use this. Including the judges.', 'Unlicensed code: the "look but don\'t touch" museum exhibit of open source.'],
      fix: `## License\n\nMIT. See [LICENSE](LICENSE).`,
    },
    {
      id: 'contributing', label: 'Contributing', weight: 4,
      pass: hasHeading(md, /contribut/i) || /CONTRIBUTING\.md/i.test(md),
      why: 'Signals the project is alive and welcomes help.',
      roast: ['No contributing guide. Help is clearly not wanted here.', 'Contributing section missing. Lone-wolf energy.'],
      fix: `## Contributing\n\nPRs welcome! Open an issue first for big changes. Run \`npm test\` before submitting.`,
    },
    {
      id: 'badges', label: 'Badges', weight: 3,
      pass: /shields\.io|badge|\/badges?\//i.test(md),
      why: 'A couple of badges (license, build, demo) add instant credibility.',
      roast: ['No badges. Not even a "made with ❤️" one?', 'Badge count: zero. Credibility shields: down.'],
      fix: `![License](https://img.shields.io/badge/license-MIT-blue) ![Demo](https://img.shields.io/badge/demo-live-brightgreen)`,
    },
    {
      id: 'alt', label: 'Image alt text', weight: 2,
      pass: imagesWithoutAlt === 0,
      why: `${imagesWithoutAlt} image(s) have no alt text, which hurts accessibility and makes broken images meaningless.`,
      roast: ['Images with no alt text: accessibility left the chat.', 'Your images are nameless. Screen readers say hi.'],
      fix: `![Describe what the screenshot shows](docs/screenshot.png)`,
    },
    {
      id: 'topics', label: 'Repo topics & description', weight: 3,
      pass: meta ? !!meta.description && (meta.topics || []).length >= 2 : true,
      why: 'Topics and a description make the repo discoverable and give judges context from the repo page.',
      roast: ['No repo description or topics. Even GitHub doesn\'t know what this is.', 'Topics: none. Discoverability: witness protection.'],
      fix: `Repo page → ⚙️ next to "About" → add a one-line description and topics like: hackathon, flagsmith, ${repo.toLowerCase().split(/[-_]/)[0]}`,
      fixIsText: true,
    },
  ];

  for (const c of checks) c.roast = pick(c.roast, seed + c.id.length);

  const score = checks.reduce((s, c) => s + (c.pass ? c.weight : 0), 0);
  const failed = checks.filter((c) => !c.pass).sort((a, b) => b.weight - a.weight);
  const passed = checks.filter((c) => c.pass);
  return { slug, name, score, failed, passed, words: w, empty: md.trim().length === 0 };
}

export function roastHeadline(score, failed, slug) {
  const seed = hash(slug);
  const top = failed[0]?.label.toLowerCase();
  if (score >= 90) return pick(['We tried to roast this and failed. Judges will love it.', 'Annoyingly good. We had jokes ready and everything.'], seed);
  if (score >= 70) return pick([`Solid README… that somehow forgot the ${top}.`, `So close to great. Then it tripped over the ${top}.`], seed);
  if (score >= 40) return pick(['This README has the energy of a sticky note on the fridge.', 'It\'s giving "I\'ll finish the docs after the deadline."'], seed);
  return pick(['This isn\'t a README, it\'s a cry for help.', 'The judges will open this, sigh, and close the tab.'], seed);
}

export function checklistHeadline(score, failed) {
  const potential = Math.min(100, score + failed.reduce((s, c) => s + c.weight, 0));
  if (!failed.length) return 'Every check passes. This README is judge-ready.';
  const n = Math.min(failed.length, 3);
  const quick = score + failed.slice(0, n).reduce((s, c) => s + c.weight, 0);
  return `${failed.length} fix${failed.length === 1 ? '' : 'es'} to reach ${potential}. The top ${n} alone get you to ${quick}.`;
}
