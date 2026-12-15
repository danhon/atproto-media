import { anonymousFetch } from '#transport';

export type Transport = {
  /** For offline fixtures or a host's equally restrictive SSRF-aware transport. */
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  onResponse?: (event: { status: number; elapsedMs: number }) => void;
};

export function transport({ fetch = anonymousFetch, onResponse }: Transport) {
  return async (url: string, signal: AbortSignal) => {
    signal.throwIfAborted();
    const start = performance.now();
    const response = await fetch(url, {
      method: 'GET', credentials: 'omit', redirect: 'error', cache: 'no-store',
      referrerPolicy: 'no-referrer', headers: { Accept: 'application/json' }, signal,
    });
    if (!response.body || response.status === 206 || response.redirected || response.status >= 300 && response.status < 400
      || Number(response.headers.get('age') ?? '0') !== 0) {
      await response.body?.cancel();
      throw new Error('Unexpected upstream response');
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let bytes = 0;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 512_000) {
        await reader.cancel();
        throw new Error('Response exceeds budget');
      }
      chunks.push(chunk.value);
    }
    onResponse?.({ status: response.status, elapsedMs: Math.round(performance.now() - start) });
    return new Response(new Blob(chunks), {
      status: response.status, headers: { 'content-type': response.headers.get('content-type') ?? '' },
    });
  };
}

export async function body(response: Response) {
  if (!response.ok) throw new Error('Upstream unavailable');
  return response.json();
}
