import { effectiveSkin, href } from '../contract.mjs';

// The browser may load exactly one local document and its fixture resources.
// Don't follow redirects, contact external hosts, or include request URLs in reports.
export async function watchNetwork(context, origin) {
  const base = new URL(origin);
  if (base.origin !== origin || base.protocol !== 'http:' || base.hostname !== '127.0.0.1') {
    throw new Error('Expected a loopback HTTP fixture');
  }
  let allowed = new Set();
  const loaded = new Set();
  const failures = [];
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== 'GET' || url.origin !== origin || !allowed.has(url.pathname + url.search)) {
      failures.push('network: unapproved request');
      return route.abort();
    }
    const response = await route.fetch({ maxRedirects: 0 });
    if (url.pathname === '/assets/missing.css' && response.status() === 404) {
      // Chromium may fail the stylesheet before notifying response listeners.
      loaded.add('missing');
    }
    if (response.status() >= 300 && response.status() < 400) {
      failures.push('network: unexpected redirect');
      return route.abort();
    }
    return route.fulfill({ response });
  });
  await context.routeWebSocket('**/*', socket => {
    failures.push('network: unexpected WebSocket');
    return socket.close();
  });
  context.on('response', response => {
    const resource = new URL(response.url()).pathname;
    if (response.ok()) loaded.add(resource);
    else if (!(response.status() === 404 && resource === '/assets/missing.css')) {
      failures.push(`network: unexpected HTTP ${response.status()}`);
    }
  });
  context.on('weberror', () => failures.push('script: page error'));
  return {
    begin(input) {
      const style = effectiveSkin(input);
      allowed = new Set([href(input).split('#')[0], '/assets/club.css', `/assets/${style}.css`]);
      if (style === 'orbit') allowed.add('/assets/stars.svg');
      if (!['revoked', 'unauthorized'].includes(input.state)) {
        const art = input.skin === 'standard' || input.pair !== 'off' ? 'dialup' : input.skin;
        allowed.add(`/assets/${art}.svg`);
      }
      if (['invalid', 'missing'].includes(input.scenario)) allowed.add(`/assets/${input.scenario}.css`);
      loaded.clear();
    },
    results(input) {
      const style = effectiveSkin(input);
      if (!loaded.has(`/assets/${style}.css`)) failures.push('style: stylesheet did not load');
      if (input.scenario === 'missing' && !loaded.has('missing')) failures.push('style: missing sheet case did not run');
      if (input.scenario === 'invalid' && !loaded.has('/assets/invalid.css')) failures.push('style: invalid sheet case did not run');
      return failures.splice(0);
    },
  };
}
