// A tiny stand-in for the Flagsmith edge API + events API, for local testing only.
// It buckets identities 50/50 into the `result_tone` experiment (deterministic
// hash, like Flagsmith) and logs every event the SDK sends.
//
//   node sim/mock-flagsmith.mjs            # listens on :8787
//   VITE_FLAGSMITH_ENV_KEY=test VITE_FLAGSMITH_API_URL=http://localhost:8787/api/v1/ \
//   VITE_FLAGSMITH_EVENTS_URL=http://localhost:8787/ VITE_GITHUB_API=http://localhost:8787/gh npm run dev

import http from 'node:http';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const PORT = +(process.env.PORT || 8787);
const LOG = process.env.EVENT_LOG || '/tmp/mock-events.json';
const events = [];
const SAMPLE_README = `# my-hackathon-app\n\nThis is my project for the hackathon. It uses React and Node and it is very cool and does many things for users.\n\n## Setup\n\nnpm install then npm start\n`;

function bucket(identifier) {
  const h = createHash('md5').update(`result_tone:${identifier}`).digest();
  return h.readUInt32BE(0) % 2 === 0 ? 'fixes_first' : 'roast_first';
}

function identityResponse(identifier) {
  const variant = bucket(identifier);
  return {
    identifier,
    traits: [],
    flags: [{
      feature: { id: 1, name: 'result_tone', type: 'MULTIVARIATE' },
      enabled: true,
      feature_state_value: variant === "fixes_first" ? "control" : variant,
      variant,
      metadata: { experiment: { id: 7, name: 'Roast vs checklist tone', in_experiment: true } },
    }],
  };
}

const server = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    const send = (code, obj) => { res.writeHead(code, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (url.pathname === '/api/v1/identities/') {
      const identifier = req.method === 'POST' ? JSON.parse(body || '{}').identifier : url.searchParams.get('identifier');
      return send(200, identityResponse(identifier));
    }
    if (url.pathname === '/api/v1/flags/') return send(200, []);
    // Minimal GitHub API stand-in (VITE_GITHUB_API=http://localhost:8787/gh)
    const gh = url.pathname.match(/^\/gh\/repos\/([^/]+)\/([^/]+)(\/readme)?$/);
    if (gh) {
      if (gh[1] === 'missing') return send(404, { message: 'Not Found' });
      if (gh[3]) { res.writeHead(200, { ...cors, 'Content-Type': 'text/plain' }); return res.end(SAMPLE_README); }
      return send(200, { name: gh[2], owner: { login: gh[1] }, description: 'A hackathon project', homepage: '', topics: ['hackathon'], license: null });
    }
    if (url.pathname === '/v1/events' && req.method === 'POST') {
      const parsed = JSON.parse(body);
      const batch = Array.isArray(parsed) ? parsed : parsed.events || [parsed];
      for (const e of batch) events.push({ ...e, _envKey: req.headers['x-environment-key'] });
      writeFileSync(LOG, JSON.stringify(events, null, 2));
      if (process.env.VERBOSE) console.log('events +', batch.length, batch.map((e) => e.event).join(','));
      return send(202, {});
    }
    send(404, { detail: 'not found' });
  });
});

server.listen(PORT, () => console.log(`mock flagsmith on http://localhost:${PORT}  (events -> ${LOG})`));
