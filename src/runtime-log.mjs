import { myClubsPath } from './club-address.mjs';

// Only route families cross the HTTP logging boundary.
export function routeFamily(path, asset) {
  if (path === '/api/healthz') return 'health';
  if (path === '/api/actors/typeahead') return 'picker';
  if (asset) return 'asset';
  if (path === '/') return 'home';
  if (path === '/host-waitlist' || path === '/host-waitlist/received') return 'waitlist';
  if (path === '/api/resolve') return 'resolver';
  if (path === myClubsPath || path.startsWith('/@') || /^\/clubs?(\/|$)/.test(path)) return 'club';
  if (/^\/account(\/|$)/.test(path)) return 'account';
  if (/^\/(?:oauth(?:\/|-)|login$|logout$|\.well-known\/jwks)/.test(path)) return 'oauth';
  if (/^\/(?:watch-check|episode\/watch)(\/|$)/.test(path)) return 'watch';
  if (/^\/(?:api\/)?events(\/|$)/.test(path)) return 'release';
  if (/^\/shows\/[^/]+\/episodes\/[^/]+\/?$/.test(path)) return 'episode';
  if (/^\/(?:api\/)?episodes?(\/|$)/.test(path)) return 'episode';
  if (/^\/(?:api\/catalog|catalog|franchises|shows)(\/|$)/.test(path)) return 'catalog';
  if (/^\/docs(\/|$)/.test(path)) return 'docs';
  return 'unknown';
}

export function createRequestObserver(log) {
  let suppressed = 0;
  const failingRoutes = new Set();
  function flush() {
    if (suppressed) log.emit('http.suppressed', { count: suppressed });
    suppressed = 0;
  }
  const timer = log && setInterval(flush, 60_000).unref();
  return {
    observe(req, res) {
      if (!log) return;
      let route = 'unknown';
      const method = ['GET', 'HEAD', 'POST'].includes(req.method) ? req.method : 'OTHER';
      const start = performance.now();
      function complete() {
        res.off('finish', complete);
        res.off('close', complete);
        const outcome = res.writableFinished ? 'finished' : 'aborted';
        // Before headers, zero means no HTTP status was sent to the peer.
        const status = res.headersSent ? res.statusCode : 0;
        if (outcome === 'finished') {
          if (status >= 500) failingRoutes.add(route);
          if (status >= 200 && status < 400 && failingRoutes.delete(route)) {
            log.emit('http.recovered', { route, status });
          }
        }
        const routine = ['health', 'asset', 'picker'].includes(route) && (method === 'GET' || method === 'HEAD');
        if (routine && outcome === 'finished' && status >= 200 && status < 400) {
          suppressed = Math.min(suppressed + 1, 2_147_483_647);
          return;
        }
        log.emit('http.completed', { route, method, status, outcome, duration_ms: Math.round(performance.now() - start) });
      }
      res.once('finish', complete);
      res.once('close', complete);
      return family => { route = family; };
    },
    close() {
      clearInterval(timer);
      flush();
    },
  };
}

export function refreshObserver(log, reader) {
  let degraded = false;
  const milestones = new Set();
  return outcome => {
    if (outcome === 'cached' || outcome === 'coalesced') {
      if (milestones.has(outcome)) return;
      milestones.add(outcome);
    } else {
      milestones.clear();
      if (outcome === 'ready' && degraded) outcome = 'recovered';
      degraded = outcome === 'partial' || outcome === 'unavailable';
    }
    log?.emit('catalog.refresh', { reader, outcome });
  };
}
