import { effectiveSkin, href, views } from './contract.mjs';

// Trusted editorial examples. Every skin uses the same templates.
const editions = {
  dialup: {
    alt: 'A luminous skull above a city of pixels.',
    stamp: 'CONNECT 14400 · NODE 03/04',
    caption: '░▒▓ NIGHT SHIFT BBS v2.04 ▓▒░',
    heading: 'Message of the day', label: 'SYSOP',
    entry: 'Line 2 is down. My sister needs the phone. You have 38 minutes left on this call. Enough time to tell us what that noise was?',
    badge: 'ZMODEM OK', signature: 'Never log off angry.  — byte', counter: 'Calls 001407',
  },
  cutup: {
    alt: 'A halftone eye, a barcode and a neon paper stamp.',
    stamp: 'Vol. 1 / No. 1     •     50¢ or trade',
    caption: 'FIG. A   /   EYE CONTACT IS EXPENSIVE',
    heading: 'Letter from the editor', label: 'PASTE-UP',
    entry: 'We blew the whole budget on toner. Tear out the schedule, tape it to the fridge and send in your best drawing of a capsule hotel by Friday.',
    badge: 'XEROX FREELY', signature: 'Fold here & pass it on. — byte', counter: 'Ed. 42 of 100',
  },
  orbit: {
    alt: 'A violet planet encircled by bright rings.',
    stamp: '★ Welcome to my little corner of cyberspace!! ★',
    caption: 'This page is part of the Sprawl Web Ring',
    heading: 'What’s NEW?', label: 'Webmistress',
    entry: '1/22 ~ I made the planet myself!! Also fixed the broken link to our Episode 1 board. Please borrow a button for your links page. No hotlinking ^_^',
    badge: 'BEST AT 800×600', signature: 'Thanks for stopping by!! ♥ byte', counter: '001407',
  },
  desk: {
    alt: 'A little desktop computer and a stack of floppy disks.',
    stamp: 'ClubWare 98   /   Personal Edition',
    caption: 'C:\\FANS\\NEURO\\desktop.bmp',
    heading: 'Readme.txt', label: 'Administrator',
    entry: 'Welcome to the network! I put both premiere dates in the calendar. If you hear a modem in the episode, please say what speed you think it is.',
    badge: '16-bit color', signature: 'All devices working properly. — byte', counter: '14.2 MB free',
  },
  liquid: {
    alt: 'Chrome headphones on a blue glass surface.',
    stamp: 'phase 01     /     digital audio society',
    caption: 'STEREO   •   44.1 kHz   •   192 kbps',
    heading: 'Liner notes', label: 'MIX BY',
    entry: 'Put your headphones on for the first minute. I’m building a mix from the sounds everybody catches. Send time codes to the Episode 1 thread.',
    badge: 'BASS +6', signature: 'A side project of dj byte', counter: '00:01:07',
  },
  block: {
    alt: 'An elevated train passing the pixel towers of Chiba.',
    stamp: 'PORTSIDE  /  CHIBA CITY  /  BLOCK 07',
    caption: 'Map 07 • The last train out of Chiba',
    heading: 'Town notice', label: 'Caretaker',
    entry: 'The little pink building is our club room. I added the train after last week’s vote. Next up, a vending machine. What should it sell?',
    badge: '100% PIXELS', signature: 'Tiles laid by byte, one dot at a time.', counter: 'Pop. 012',
  },
  iris: {
    alt: 'A portrait of a woman wearing headphones surrounded by cherry blossoms.',
    stamp: 'glass garden  ·  layout no. 07  ·  in bloom',
    caption: '♥ headphones & cherry blossom / by byte',
    heading: 'Dear diary,', label: 'Mood ♡ dreamy',
    entry: 'Stayed up until 3 finishing the headphones on this layout. The flowers took forever. Tell me if you hear the same little tune I do in the opening.',
    badge: 'i ♥ fan art', signature: 'with love, byte  (´｡• ᵕ •｡`)', counter: '1,407 petals',
  }
};

const labels = {
  home: 'Home', schedule: 'Schedule', episode: 'Episode 1', threads: 'Threads',
  discussion: 'Discussion', reply: 'Reply #2', member: 'Member'
};
const dates = ['Jan 22', 'Jan 22', 'Jan 29', 'Feb 5', 'Feb 12', 'Feb 19', 'Feb 26', 'Mar 5', 'Mar 12', 'Mar 19'];
export const messages = [
  ['static', '9:04 pm', 'I paused the opening because I thought the fridge had kicked in. That low hum goes up a note just as the lights come on. Anyone else hear it?'],
  ['softserve', '9:11 pm', 'The hum changes when the door opens. Around 00:48. I went back twice. The sign in the window buzzes in the same key.'],
  ['byte', '9:23 pm', 'I made my flatmate stand by the fridge while I hit play again. Can confirm it’s the show.']
];

// All URL values come from the finite vocabulary in contract.mjs.
function url(input, overrides) {
  return href(input, overrides).replaceAll('&', '&amp;');
}

function schedule(input) {
  return `<section id="schedule">
    <h2>Season 1 <small>2027</small></h2>
    <ol>${dates.map((date, i) => `<li>${i === 0 ? `<a href="${url(input, { view: 'episode' })}">Ep 01</a>`
      : 'Ep ' + String(i + 1).padStart(2, '0')} <span>${date}</span></li>`).join('')}</ol>
    <small>Pacific dates. This demo covers Episode 1.</small>
  </section>`;
}

function episode(input) {
  return `<section id="episode">
    <h2>Episode 1 <small>Jan 22</small></h2>
    <p>Double premiere! Watch on your own time. Save Episode 2 for its own discussion.</p>
    ${input.state === 'member' ? `<a class="cta" href="${url(input, { view: 'threads' })}">See episode threads →</a>` : '<p>Sign in to read the threads.</p>'}
  </section>`;
}

function home(input, art, site) {
  return `<figure>
    <img src="/assets/${art}.svg" width="660" height="360" alt="${site.alt}">
    <figcaption>${site.caption}</figcaption>
  </figure>
  <aside class="letter">
    <h2>${site.heading}</h2>
    <p>${site.entry}</p>
    <div class="signed">${site.label} · byte</div>
  </aside>
  ${episode(input)}
  ${schedule(input)}
  <div class="badges"><b>${site.badge}</b> <span>${site.counter}</span></div>`;
}

function discussion(input) {
  return `<section id="thread">
    <div class="identity">Episode 1 · ${input.view === 'reply' ? 'Direct reply #2' : 'Discussion'}</div>
    <h2>That hum in the opening</h2>
    <p class="boundary">Members only · Episode 1 spoilers · No book spoilers</p>
    ${messages.map(([name, time, text], i) => `
      <article id="message-${i + 1}" tabindex="-1">
        <div class="author">
          <b>${i === 1 ? `<a href="${url(input, { view: 'member' })}">${name}</a>` : name}</b>
          <small>${time}</small>
          ${i === 1 ? `<a href="${url(input, { view: 'reply' })}">#2</a>` : `<span>#${i + 1}</span>`}
        </div>
        <p>${text}</p>
      </article>`).join('')}
    <a class="return" href="${url(input, { view: 'threads' })}">← All threads</a>
  </section>`;
}

function content(input, art, site) {
  switch (input.view) {
    case 'home': return home(input, art, site);
    case 'schedule': return schedule(input);
    case 'episode': return episode(input);
  }
  if (input.state === 'guest') return '<section><h2>Members only</h2><p>Sign in to see this page.</p></section>';
  switch (input.view) {
    case 'threads':
      return `<section id="threads">
        <h2>Episode 1 threads</h2>
        <ol><li><a class="cta" href="${url(input, { view: 'discussion' })}">That hum in the opening</a>
          <span>2 replies · Latest at 9:23 pm</span></li></ol>
      </section>`;
    case 'member':
      return `<section id="member">
        <h2>softserve</h2>
        <p class="author"><b>@softserve.example</b> · Member since January</p>
        <p>I collect field recordings and draw maps of imaginary arcades. Currently rewinding every scene with a vending machine.</p>
        <a class="cta" href="${url(input, { view: 'reply' })}">Read my reply in Episode 1 →</a>
      </section>`;
    case 'discussion':
    case 'reply': return discussion(input);
  }
}

function presentation(input, name) {
  const art = input.pair === 'off' && input.skin !== 'standard' ? input.skin : 'dialup';
  const site = editions[art];
  const destinations = input.state === 'member' ? views : ['home', 'schedule', 'episode'];
  return `<div data-club>
    <main class="${input.view === 'home' ? 'home' : 'reading'}">
      <header>
        <div class="stamp">${site.stamp}</div>
        <h1>${name} <span>TV Club</span></h1>
      </header>
      <nav class="menu" aria-label="Club">
        ${destinations.map(view => `<a href="${url(input, { view })}"${input.view === view ? ' aria-current="page"' : ''}>${labels[view]}</a>`).join('')}
      </nav>
      ${content(input, art, site)}
      <footer>${site.signature}</footer>
    </main>
  </div>`;
}

function actions(input) {
  if (input.state !== 'member' || !['discussion', 'reply'].includes(input.view)) return '';
  return `<div class="app-actions">
    <details><summary data-control="reply">Reply</summary>
      <label>Message <textarea rows="3" autocomplete="off" placeholder="Episode 1 only. No book spoilers."></textarea></label>
      <button type="button" disabled>Post reply</button>
      <small>Local demo. Nothing is sent or saved.</small>
    </details>
    <details><summary data-control="moderation">Report a post</summary>
      <p>Reports go to the club host. Reporting is disabled in this demo.</p>
    </details>
  </div>`;
}

export function renderPage(input) {
  const skin = effectiveSkin(input);
  const privateView = ['revoked', 'unauthorized'].includes(input.state);
  const name = input.pair === 'off' ? 'Neuromancer' : 'Friday Night';
  const host = input.pair === 'b' ? '@jo.example' : '@rae.example';
  const enter = url(input, { state: 'member' });
  const title = privateView ? 'Page unavailable' : `${name} · ${labels[input.view]}`;
  const reset = url(input, { standard: !input.standard, scenario: 'normal' });
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · TV Club</title>
  <link rel="stylesheet" href="/assets/club.css">
  <link rel="stylesheet" href="/assets/${skin}.css">
</head>
<body data-view="${input.view}" data-skin="${skin}">
  <div class="app-bar">
    <a class="brand" href="/">← All skins</a>
    ${privateView ? '' : `<span data-control="identity">${name} · ${host}</span>`}
    <a data-control="reset" href="${reset}">${input.standard ? 'Use club design' : 'Standard appearance'}</a>
    ${input.state === 'member' ? `<details><summary data-control="permissions">Permissions</summary>
      <p>Members can read and reply. Only the host can invite people or change club settings.</p>
    </details>` : ''}
    ${privateView || input.state === 'guest' ? `<a data-control="sign-in" href="${enter}">Sign in (demo)</a>` : ''}
    <small>DEMO · ${input.mode.toUpperCase()}</small>
  </div>
  ${privateView ? '<main class="notice"><h1>Page unavailable</h1></main>'
    : input.state === 'spoiler' ? `<main class="notice">
      <h1>Episode 1 spoilers</h1>
      <p>This page may reveal details of the opening episode. Continue only if you’re ready.</p>
      <a data-control="spoiler" href="${enter}">Continue to ${labels[input.view]}</a>
      <a href="/">Go back</a>
    </main>` : presentation(input, name)}
  ${actions(input)}
</body>
</html>`;
}
