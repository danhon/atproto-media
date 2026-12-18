// The one step that needs a browser: a person approving an app to act as the
// Group ("Sign it in as <Group>"), which is how any other client gets a Group
// session whose scope can manage a Space. A loopback OAuth client of the Group
// host is made here; a headless browser signs the synthetic person in at the
// console (through their own PDS) and presses the approval. Returns a session
// that calls the host as the Group, bound to that person.
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { Dpop, world } from './lib.mjs';

const secrets = JSON.parse(readFileSync(join(process.env.STATE_DIR ?? '/state', 'accounts.private.json'), 'utf8'));
const b64 = (b) => Buffer.from(b).toString('base64url');
let browser;
export const closeBrowser = async () => { await browser?.close(); browser = undefined; };

async function form(dpop, path, fields) {
  for (let i = 0; i < 2; i++) {
    const url = `${world.groupHost}${path}`;
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', dpop: dpop.proof('POST', url) }, body: new URLSearchParams(fields) });
    dpop.nonce = res.headers.get('dpop-nonce') ?? dpop.nonce;
    const body = await res.json().catch(() => ({}));
    if (body?.error === 'use_dpop_nonce' && i === 0) continue;
    return { ok: res.ok, status: res.status, body };
  }
}

/** Walks the provider's pages (console sign-in, the PDS's sign-in and consent, the Group approval) until the callback. */
async function walk(page, alias, callback) {
  let fails = 0;
  for (let i = 0; i < 40; i++) {
    await page.waitForLoadState('domcontentloaded').catch(() => {});
    if (page.url().startsWith(callback)) return new URL(page.url());
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    if (page.url().startsWith(callback)) return new URL(page.url());
    const url = page.url();
    const said = (await page.locator('body').innerText().catch(() => '')).slice(0, 300);
    if (/failed|refused|not allowed|can.t sign/i.test(said) && !(await page.locator('input[type=password]').count())) { fails += 1; if (fails > 2) throw new Error('Provider refused approval'); }
    const pw = page.locator('input[type=password]');
    if (await pw.count() && await pw.first().isVisible()) {
      const ident = page.locator('input[name=identifier], input[name=username]');
      if (await ident.count() && !(await ident.first().inputValue())) await ident.first().fill(secrets[alias].handle);
      await pw.first().fill(secrets[alias].password);
      await page.locator('button[type=submit]').first().click();
      await pw.first().waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
      continue;
    }
    const approve = page.getByRole('button', { name: /^(authorize|approve|allow|accept|sign it in)/i });
    if (await approve.count() && await approve.first().isVisible()) {
      if (!(await approve.first().isEnabled())) { await page.waitForTimeout(300); continue; }
      await approve.first().click();
      await page.waitForURL((u) => u.href !== url, { timeout: 15000 }).catch(() => {});
      continue;
    }
    const handle = page.locator('input[name=handle]').first();
    if (await handle.count() && !(await handle.isVisible())) { await page.getByRole('button', { name: 'Sign in' }).first().click().catch(() => {}); await page.waitForTimeout(300); }
    if (await handle.count() && await handle.isVisible()) {
      await handle.fill(secrets[alias].handle);
      await page.locator('button[type=submit]:visible').first().click();
      await page.waitForURL((u) => u.href !== url, { timeout: 15000 }).catch(() => {});
      continue;
    }
    await page.waitForTimeout(700);
  }
  throw new Error('Approval did not complete');
}

/**
 * `alias` approves a new loopback app to act as `group` with `scope`.
 * Returns { ok, scope, member, call(nsid, opts) } or { ok:false, stage, ... }.
 */
export async function groupSession(alias, group, scope) {
  const server = createServer((req, res) => { res.writeHead(200, { 'cache-control': 'no-store' }); res.end('Returned'); }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const callback = `http://127.0.0.1:${server.address().port}/callback`;
  const clientId = `http://localhost/?${new URLSearchParams({ redirect_uri: 'http://127.0.0.1/callback', scope })}`;
  const dpop = new Dpop(); const verifier = b64(randomBytes(32)); const state = b64(randomBytes(16));
  try {
    const par = await form(dpop, '/oauth/par', { client_id: clientId, response_type: 'code', code_challenge: b64(createHash('sha256').update(verifier).digest()),
      code_challenge_method: 'S256', state, redirect_uri: callback, scope, login_hint: group });
    if (!par.ok) return { ok: false, stage: 'par', status: par.status, error: par.body?.error };
    browser ??= await chromium.launch({ executablePath: '/usr/bin/chromium-headless-shell', args: ['--no-sandbox', `--host-resolver-rules=MAP ${new URL(world.console).hostname} 127.0.0.1`] });
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await context.newPage();
    let back;
    try {
      await page.goto(`${world.groupHost}/oauth/authorize?${new URLSearchParams({ client_id: clientId, request_uri: par.body.request_uri })}`);
      back = await walk(page, alias, callback);
    } catch { return { ok: false, stage: 'browser', error: 'Browser approval failed' }; } finally { await context.close(); }
    if (back.searchParams.get('state') !== state) return { ok: false, stage: 'callback', error: 'state mismatch' };
    if (back.searchParams.get('error')) return { ok: false, stage: 'approval', error: back.searchParams.get('error') };
    const tok = await form(dpop, '/oauth/token', { grant_type: 'authorization_code', code: back.searchParams.get('code'), code_verifier: verifier, redirect_uri: callback, client_id: clientId });
    if (!tok.ok) return { ok: false, stage: 'token', status: tok.status, error: tok.body?.error };
    const token = tok.body.access_token;
    return { ok: true, scope: tok.body.scope, sub: tok.body.sub, member: tok.body.member, expiresIn: tok.body.expires_in,
      call: (nsid, o = {}) => dpop.send(world.groupHost, nsid, { ...o, token }) };
  } finally { server.close(); }
}
