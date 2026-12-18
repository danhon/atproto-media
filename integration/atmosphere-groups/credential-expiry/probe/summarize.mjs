// Reduces one run's observations.jsonl to, per reader, client, route and target:
// the last time it was served and the first time it was refused, in seconds
// after that reader's change and relative to the retained credential's exp.
//   node probe/summarize.mjs <evidence/run-dir>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.argv[2];
const run = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8'));
const schedule = run.events.find(event => event.what === 'schedule');
const end = run.events.find(event => event.what === 'observation ended');
if (!schedule || !end || !(Date.parse(end.at) >= Date.parse(schedule.plannedEnd))) {
  throw new Error('Incomplete observation window');
}
if (schedule.smoke || run.kind.startsWith('SMOKE')) {
  throw new Error('Smoke run only. Cannot report an expiry measurement.');
}
const obs = readFileSync(join(dir, 'observations.jsonl'), 'utf8').trim().split('\n').map((x) => JSON.parse(x));
import { served, refused } from './read-result.mjs';
// The first archived experiment predates the row counter.
const expected = run.observationCount ?? (run.run === 'expiry-20261218T015130' ? 6116 : undefined);
if (obs.length !== expected) throw new Error('Incomplete observations');
for (const [reader, scenario] of Object.entries(run.scenarios)) {
  const sample = obs.filter(o => o.reader === reader && o.label === 'timed');
  if (!sample.some(o => o.client === 'fresh-new-sign-in')) throw new Error('Missing timed sign-in');
  if (scenario === 'never') continue;
  const expiry = run.credentials[reader]?.exp * 1000;
  if (!sample.some(o => o.client === 'retained-raw' && Date.parse(o.t) >= expiry)) {
    throw new Error('Missing retained observations through expiry');
  }
}
const inconclusive = obs.filter(o => !served(o) && !refused(o));
if (inconclusive.length) {
  throw new Error(`Incomplete timing evidence: ${inconclusive.length} inconclusive observations. Inspect the raw rows before drawing conclusions.`);
}
const groups = new Map();
for (const o of obs) {
  const client = o.client === 'fresh-new-sign-in' ? 'fresh' : o.client;
  const k = [o.reader, o.scenario, client, o.route, o.target].join('\t');
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push(o);
}
const fmt = o => {
  if (!o) return '-';
  const expiry = o.rawExpInSec == null ? 'no retained credential'
    : `exp ${o.rawExpInSec >= 0 ? 'in ' : 'passed '}${Math.abs(o.rawExpInSec)}s`;
  const when = o.completedAt ? 'operation start' : 'round start';
  return `${o.sinceChangeSec}s after change (${when}, ${expiry})`;
};
const rows = [];
for (const [k, list] of groups) {
  const after = list.filter((o) => o.sinceChangeSec !== null && o.sinceChangeSec >= 0);
  const pre = list.filter((o) => o.sinceChangeSec === null);
  const lastServed = [...after].reverse().find(served);
  const firstRefused = after.find(refused);
  const refusedAfterServed = lastServed ? after.find((o) => refused(o) && o.t > lastServed.t) : firstRefused;
  const results = [...new Set(after.filter(refused).map((o) => o.result))];
  // Was it ever served again after a refusal? (flapping would matter)
  const flaps = after.some((o, i) => served(o) && after.slice(0, i).some(refused));
  const [reader, scenario, client, route, target] = k.split('\t');
  rows.push({ reader, scenario, client, route, target, before: pre.length ? [...new Set(pre.map((o) => o.result.replace(/ \{.*/, '')))].join(' / ') : '-', observations: after.length,
    servedCount: after.filter(served).length, lastServed: fmt(lastServed), firstRefusalAfterLastServed: fmt(refusedAfterServed), refusals: results.join(' / ').replace(/ \{[^}]*\}/g, ''), servedAgainAfterRefusal: flaps });
}
writeFileSync(join(dir, 'summary.json'), JSON.stringify(rows, null, 1));
const md = ['| Reader | Scenario | Client | Route | Target | Before | Obs after | Served | Last served | First refusal after that | Refusal | Served again after a refusal |', '|---|---|---|---|---|---|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.reader} | ${r.scenario} | ${r.client} | ${r.route} | ${r.target} | ${r.before} | ${r.observations} | ${r.servedCount} | ${r.lastServed} | ${r.firstRefusalAfterLastServed} | ${r.refusals || '-'} | ${r.servedAgainAfterRefusal ? 'YES' : 'no'} |`)].join('\n');
writeFileSync(join(dir, 'summary.md'), md + '\n');
console.log(md);
