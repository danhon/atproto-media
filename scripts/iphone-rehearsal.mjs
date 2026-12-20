// Issue #59. Only public URLs go through WebDriver. The operator drives real accounts.
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { pathToFileURL } from 'node:url';

const home = 'https://tvclub.verylittlegravitas.com/';
const show = 'https://media.experiments.verylittlegravitas.com/shows/neuromancer/episodes/';
const checks = ['Install metadata', 'Offline assets in clean Safari', 'Episode 1 public page', 'Episode 2 public page'];

// Executed inside the isolated Safari window. Return booleans only.
async function inspectInstall(expected) {
  if (location.href !== expected) return false;
  const manifest = document.querySelector('link[rel=manifest]');
  const icon = document.querySelector('link[rel=apple-touch-icon]');
  let install = false;
  if (manifest?.href === expected + 'manifest.webmanifest' && icon) {
    const response = await fetch(manifest.href, { redirect: 'error' });
    if (!response.ok) return false;
    const data = await response.json();
    const icons = [icon.href];
    for (const size of [192, 512]) {
      const item = data.icons?.find(entry => entry.sizes === size + 'x' + size && entry.type === 'image/png');
      if (!item?.src) return false;
      icons.push(new URL(item.src, manifest.href).href);
    }
    for (const url of icons) {
      if (new URL(url).origin !== location.origin) return false;
      const image = await fetch(url, { redirect: 'error' });
      if (!image.ok || image.headers.get('content-type')?.split(';')[0] !== 'image/png') return false;
    }
    install = data.name === 'TV Club' && data.display === 'standalone' &&
      data.start_url === '/' && data.scope === '/' && data.id === '/';
  }
  return install;
}

async function inspectOffline(expected) {
  if (location.href !== expected) return false;
  const ready = await Promise.race([
    navigator.serviceWorker?.ready,
    new Promise(resolve => setTimeout(resolve, 10000)),
  ]);
  if (ready?.active?.scriptURL !== expected + 'tvclub-worker.js') return false;
  const names = await caches.keys();
  const entries = await Promise.all(names.map(async name => (await caches.open(name)).keys()));
  const urls = entries.flat().map(entry => entry.url).sort();
  const allowed = ['offline.css', 'offline.html', 'pwa.js'].map(file => expected + 'tvclub/v1/' + file);
  return JSON.stringify(urls) === JSON.stringify(allowed);
}

function inspectEpisode(expected) {
  return location.href === expected && document.querySelector('link[rel=canonical]')?.href === expected &&
    document.querySelector('meta[property="og:site_name"]')?.content === 'ATProto Media' &&
    !!document.querySelector('h1') && !document.querySelector('.club-thread-post');
}

async function request(method, path, body) {
  const response = await fetch('http://127.0.0.1:4444' + path, {
    method, redirect: 'error', signal: AbortSignal.timeout(60000),
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('Safari command failed');
  if (method !== 'DELETE') return (await response.json()).value;
}

export async function safari(command = request, results = []) {
  const { sessionId, capabilities } = await command('POST', '/session', {
    capabilities: { alwaysMatch: {
      browserName: 'Safari', platformName: 'ios', 'safari:deviceType': 'iPhone', 'safari:useSimulator': false,
    } },
  });
  if (!sessionId) throw new Error('No Safari session');
  const root = '/session/' + encodeURIComponent(sessionId);
  const post = (path, body) => command('POST', root + path, body);
  try {
    if (capabilities.platformName?.toLowerCase() !== 'ios' || capabilities['safari:useSimulator']) {
      throw new Error('Unexpected platform');
    }
    await post('/url', { url: home });
    for (const check of [inspectInstall, inspectOffline]) {
      results.push(await post('/execute/async', {
        script: '(' + check + ')(arguments[0]).then(arguments[1], () => arguments[1](false))',
        args: [home],
      }));
    }
    for (const n of [1, 2]) {
      const url = show + 'episode-' + n;
      await post('/url', { url });
      results.push(await post('/execute/sync', { script: 'return (' + inspectEpisode + ')(arguments[0])', args: [url] }));
    }
    return results;
  } finally {
    await command('DELETE', root);
  }
}

const both = ['Safari', 'Home Screen'];
const perClub = (name, contexts, instruction) => ['A private', 'B unlisted'].map(
  club => [name + ' · ' + club, contexts, instruction],
);
export const steps = [
  ['1 Install', ['Home Screen'], 'Signed out in Safari, open ' + home + ' → Share → Add to Home Screen → Open as Web App → Add. Close and tap the icon. Expect the standalone homepage.'],
  ['2 Guest · A private', both, 'Open the private Reply signed out. Expect Page unavailable without club details. Mark a handoff to another app blocked here.'],
  ['2 Guest · B unlisted', both, 'Open the unlisted Reply signed out. Expect no posts. Follow the club link separately to check the public schedule, calendar and Apple TV link.'],
  ['2 Calendar', ['Calendar'], 'Signed out, follow both premiere events. Expect different public episode pages and no club discussion.'],
  ...perClub('3 Invitation', both, 'Start signed out with the fresh reader assigned to this context. Open this Reply link, sign in and allow club access. If a previous grant skips consent, record a returning visit separately and mark first-time consent blocked. Confirm the host, thread and selected Reply. If another app opens or you must navigate manually, record the handoff separately. Mark an untested context blocked.'),
  ['4 Reply · A private', both, 'In Introductions, start a fictional thread and reply to one message. Share message to yourself in Messages. Open an older thread.'],
  ['4 Messages · A private', ['Messages'], 'Tap the link in Messages. Check the exact Reply is selected. Record where it opened.'],
  ['4 Spoilers · A private', both, 'Open Episodes 1 and 2 separately. Check distinct discussions and spoiler guidance including the composer.'],
  ...perClub('5 Return', ['Home Screen'], 'Cold-launch from the icon. Use My clubs to find this club and reopen the Reply.'),
  ['6 Account · A private', both, 'Try A with an uninvited account. Expect no private details. Sign out and reopen as the invitee. Check the exact Reply.'],
  ['6 Consent · A private', both, 'For each context use a different invited test account that has never authorized A. Decline club access, retry and allow. Expect the same Reply. Reopen without a prompt, then switch back to the original reader. Mark blocked if no fresh account.'],
  ['6 Expiry · A private', both, 'Ask the operator to expire the test session. Renew from the link and check the exact Reply.'],
  ['7 Design · A private', both, 'Choose Standard appearance. Reload after a host redesign, then Use club design. Check the Reply stays selected and other contexts are unaffected.'],
  ['7 Accessibility · A private', both, 'Try large text, VoiceOver and keyboard focus. Check reading order, form announcements and host contact.'],
  ...perClub('8 Offline', both, 'Load this club online. Enable Airplane Mode, turn Wi-Fi off and reopen the visited link. For Home Screen also cold-launch from the icon. Expect an announced offline message and no cached schedule or posts. Reconnect and retry the same page.'),
  ...perClub('9 Revoke test reader', ['Host'], 'After all offline checks, ask this host to revoke only the two designated primary readers (Safari and Home Screen). Confirm both actions.'),
  ['9 Revocation · A private', both, 'As the revoked reader reload the private thread. Expect Page unavailable without posts and no membership in My clubs.'],
  ['9 Revocation · B unlisted', both, 'As the revoked reader reload the thread. Expect no posts and no membership in My clubs. Follow the club link separately to verify the public schedule.'],
  ...perClub('9 Sign out', both, 'Sign out and recheck the link. Expect no posts.'),
  ['Signed-in install', ['Home Screen'], 'On another clean test setup, install from signed-in Safari. Verify the active account.'],
  ['Host roles', ['Host'], 'Join B as the host of A. Check Manage club is available only in A.'],
  ...perClub('Signup', ['Isolated rehearsal'], 'Use a fresh test account and the #59 signup instructions. Check cancellation, retry, no automatic membership and exact Reply return after invitation.'),
  ['Provider states', ['Operator'], 'Simulate an unsupported provider, unavailable Space and slow writer. Check distinct guidance and labelled partial history.'],
  ['Private cache', ['Operator'], 'Inspect worker storage after reading, posting and sign-out. Expect only allowed offline assets.'],
];

export async function guide(ask, record) {
  const choices = { p: 'pass', f: 'fail', b: 'blocked' };
  for (const [name, contexts, instruction] of steps) {
    for (let context of contexts) {
      let answer;
      do {
        answer = (await ask('\n' + name + ' · ' + context + '\n' + instruction +
          '\n[p]ass / [f]ail / [b]locked / [q]uit and report > ')).trim().toLowerCase();
      } while (!Object.hasOwn(choices, answer) && answer !== 'q');
      if (answer === 'q') return;
      if (context === 'Messages') {
        const app = await ask('Opened in [s]afari / [h]ome screen / other > ');
        context += app === 's' ? ' → Safari' : app === 'h' ? ' → Home Screen' : ' → other or unknown';
      }
      record(name, context, choices[answer]);
    }
  }
}

async function main() {
  const flags = process.argv.slice(2);
  if (flags.some(flag => !['--safari', '--only'].includes(flag)) ||
      (flags.includes('--only') && !flags.includes('--safari'))) {
    console.log('node scripts/iphone-rehearsal.mjs [--safari [--only]]  See docs/tv-club-pwa.md');
    return;
  }
  const rows = [];
  const record = (name, context, result) => rows.push('| ' + name + ' | ' + context + ' | ' + result + ' |');
  if (flags.includes('--safari')) {
    console.log('Running public checks in isolated iPhone Safari…');
    const results = [];
    try { await safari(request, results); }
    catch {
      console.error('Check the unlocked iPhone, Remote Automation and safaridriver -p 4444 on the Mac.');
      process.exitCode = 1;
    }
    checks.forEach((name, i) => {
      const status = results[i] === true ? 'pass' : results[i] === false ? 'fail' : 'blocked';
      if (status !== 'pass') process.exitCode = 1;
      console.log(name, status);
      record(name, 'Safari WebDriver', status);
    });
  }
  if (!flags.includes('--only')) {
    console.log('Use test accounts and fictional posts. A is private, B unlisted. Prepare two different first-time readers invited to both clubs, one for Safari and one for Home Screen. Keep each in its assigned context. Have both Reply links ready.\nIf private data appears unexpectedly, quit and report privately.');
    const rl = createInterface({ input: stdin, output: stdout });
    try { await guide(question => rl.question(question), record); }
    finally { rl.close(); }
  }
  console.log('\n## #59 · ' + new Date().toISOString().slice(0, 10) + ' UTC' +
    '\nLive or fixture ___ · deployed SHA ___ · iPhone ___ · iOS ___\n\n| Check | Context | Result |\n|---|---|---|');
  console.log(rows.join('\n'));
  console.log('\nUnlisted checks remain untested. Add observations, owners and retest dates. Omit private data.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
