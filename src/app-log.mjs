import { createFileSink, logTimestamp } from './app-log-file.mjs';

const levels = ['DEBUG', 'INFO', 'WARNING', 'ERROR'];
const count = value => Number.isSafeInteger(value) && value >= 0;
const httpStatus = value => value === 0 || (count(value) && value >= 100 && value <= 599);
const outcomes = words => words.split(' ');
const invites = outcomes('ready replayed pending unconfirmed expired rejected unavailable');
const serviceMode = outcomes('docs demo live');
const routes = outcomes('health asset picker account club waitlist catalog resolver release episode watch docs oauth home unknown');
const registry = {
  'service.started': ['INFO', 'Service started', { mode: serviceMode, threshold: levels }],
  'service.stopped': ['INFO', 'Service stopped', {}],
  'service.failed': ['ERROR', 'Service operation failed', { reason: outcomes('startup listen request') }],
  'http.completed': ['DEBUG', 'HTTP request completed', { method: outcomes('GET HEAD POST OTHER'), route: routes, status: httpStatus, duration_ms: count, outcome: outcomes('finished aborted') }],
  'http.recovered': ['INFO', 'Route returned a successful response after a server error', { route: routes, status: httpStatus }],
  'http.suppressed': ['DEBUG', 'Routine HTTP records suppressed', { count }],
  'oauth.transition': ['DEBUG', 'OAuth transition completed', { flow: outcomes('site club media watch'), stage: outcomes('start callback'), outcome: outcomes('started accepted declined expired superseded wrong-account unavailable reused rejected') }],
  'club.publish': ['DEBUG', 'Club publication processed', { outcome: outcomes('reserved published replayed conflict renew unsupported unconfirmed expired rejected') }],
  'invite.preview': ['DEBUG', 'Invitation preview completed', { outcome: invites }],
  'invite.confirm': ['DEBUG', 'Invitation operation completed', { outcome: invites }],
  'club.operation': ['DEBUG', 'Club operation completed', { operation: outcomes('read post member-change profile appearance watch reaction setup'), outcome: outcomes('ready verified saved invited revoked partial unavailable denied conflict expired unconfirmed rejected') }],
  'catalog.refresh': ['DEBUG', 'Directory refresh processed', { reader: outcomes('catalog mapping events'), outcome: outcomes('ready partial unavailable recovered cached coalesced') }],
  'catalog.resolve': ['DEBUG', 'Catalog resolution completed', { outcome: outcomes('matched unresolved ambiguous unavailable') }],
  'directory.review': ['DEBUG', 'Directory decision completed', { operation: outcomes('visibility submit moderate discover'), outcome: outcomes('ready withheld saved known conflict rejected unavailable') }],
  'logging.invalid_level': ['WARNING', 'Invalid log level; using INFO', {}],
  'logging.file_failed': ['ERROR', 'Structured log file unavailable', {}],
  'logging.file_resumed': ['INFO', 'Structured log delivery resumed', { count }],
  'logging.console_failed': ['ERROR', 'Console log delivery failed', {}],
  'logging.suppressed': ['INFO', 'Repeated or excess records suppressed', { count }],
  'logging.errors_suppressed': ['ERROR', 'Repeated errors suppressed', { kind: outcomes('response service'), count }],
};

function severity(event, base, fields) {
  if (event === 'http.completed' && fields.status >= 500) return 'ERROR';
  if (fields.status === 429 || ['unconfirmed', 'partial', 'unavailable'].includes(fields.outcome)) return 'WARNING';
  if (['published', 'recovered'].includes(fields.outcome)) return 'INFO';
  return base;
}

export function createAppLog({ level, file, build = 'dev', stdout = process.stdout, clock = () => new Date() } = {}) {
  const threshold = levels.includes(level) ? level : 'INFO';
  const revision = typeof build === 'string' && /^[a-f0-9]{7,40}$/.test(build) ? build.slice(0, 12) : 'dev';
  const warnings = new Set();
  const errors = new Set();
  let windowStart = clock().getTime();
  let debugRecords = 0;
  let suppressed = 0;
  let repeatedErrors = 0;
  let repeatedServiceFailures = 0;
  let closed = false;
  let consoleFailed = false;

  function record(event, data, level, date) {
    // ts must be physically first for the fleet's nightly log archive.
    const details = Object.entries(data).map(([key, value]) => `${key}=${value}`).join(' ');
    return { ts: logTimestamp(date), level, logger: 'tvclub.' + event.split('.')[0],
      build: revision, msg: [registry[event][1], details].filter(Boolean).join(' '), event, ...data };
  }

  function writeConsole(row) {
    // A blocked console must not consume unbounded memory. The file has its own queue.
    if (consoleFailed || stdout.destroyed || stdout.writableNeedDrain) return false;
    try {
      stdout.write(`${row.ts} ${row.build} ${row.level} ${row.logger}: ${row.msg}\n`);
      return true;
    } catch { return false; }
  }
  function fileNotice(event, fields) {
    // The failed sink cannot report its own failure. Never include the OS error or filename.
    const severity = registry[event][0];
    if (levels.indexOf(severity) < levels.indexOf(threshold)) return;
    const row = record(event, fields, severity, clock());
    writeConsole(row);
    if (event === 'logging.file_resumed') sink.write(row);
  }
  const sink = file ? createFileSink(file, fileNotice, clock) : null;
  function consoleError() {
    if (!closed && !consoleFailed) sink?.write(record('logging.console_failed', {}, 'ERROR', clock()));
    consoleFailed = true;
  }
  stdout.on?.('error', consoleError);

  function write(row) {
    sink?.write(row);
    if (!writeConsole(row)) suppressed++;
  }
  function summary(date) {
    if (repeatedErrors) {
      write(record('logging.errors_suppressed', { kind: 'response', count: repeatedErrors }, 'ERROR', date));
      repeatedErrors = 0;
    }
    if (repeatedServiceFailures) {
      write(record('logging.errors_suppressed', { kind: 'service', count: repeatedServiceFailures }, 'ERROR', date));
      repeatedServiceFailures = 0;
    }
    if (!suppressed) return;
    const total = suppressed;
    suppressed = 0;
    if (levels.indexOf(threshold) <= levels.indexOf('INFO')) write(record('logging.suppressed', { count: total }, 'INFO', date));
  }

  function emit(event, fields = {}) {
    if (closed || typeof event !== 'string' || !Object.hasOwn(registry, event)) return;
    const [base, , schema] = registry[event];
    const data = {};
    for (const [key, rule] of Object.entries(schema)) {
      const value = fields && Object.getOwnPropertyDescriptor(fields, key)?.value;
      if (Array.isArray(rule) ? !rule.includes(value) : !rule(value)) return;
      data[key] = value;
    }
    const logLevel = severity(event, base, data);
    const date = clock();
    if (date.getTime() - windowStart >= 60_000) {
      windowStart = date.getTime();
      warnings.clear();
      errors.clear();
      debugRecords = 0;
      summary(date);
    }
    if (levels.indexOf(logLevel) < levels.indexOf(threshold)) return;
    if (logLevel === 'DEBUG' && ++debugRecords > 600) { suppressed++; return; }
    if (logLevel === 'ERROR' && (event === 'http.completed' || event === 'service.failed')) {
      const key = [event, data.route, data.status, data.reason].join(':');
      if (errors.has(key)) {
        if (event === 'http.completed') repeatedErrors++;
        else repeatedServiceFailures++;
        return;
      }
      errors.add(key);
    }
    if (logLevel === 'WARNING') {
      const key = [event, data.route, data.reader, data.operation, data.stage, data.flow, data.outcome, data.status].join(':');
      if (warnings.has(key)) { suppressed++; return; }
      warnings.add(key);
    }
    write(record(event, data, logLevel, date));
  }
  if (level != null && level !== '' && !levels.includes(level)) emit('logging.invalid_level');
  return { level: threshold, emit, async close() {
    if (!closed) summary(clock());
    closed = true;
    await sink?.close();
    // Node can emit an asynchronous error after write() has returned. Keep the
    // handler until pending writes settle, without waiting on or ending shared stdout.
    const detach = () => stdout.off?.('error', consoleError);
    if (stdout.writableLength && !stdout.destroyed) {
      try { stdout.write('', () => setImmediate(detach)); }
      catch { setImmediate(detach); }
    } else setImmediate(detach);
  } };
}
