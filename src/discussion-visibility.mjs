import { publicRepoFetch } from './publisher-repo.mjs';

const fanfareThreadUrl = /^https:\/\/fanfare\.metafilter\.com\/[1-9][0-9]*\/[A-Za-z0-9-]+$/;
const inactiveMarkup = /<!--[\s\S]*?(?:-->|$)|<(script|style|template|textarea|noscript)(?=[\s>])[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi;

function confirmsFanFareThread(html, url) {
  // MetaFilter's post template pairs the canonical URL with a public post article and footer.
  const markup = html.replace(inactiveMarkup, '');
  const head = markup.match(/<head>\s*([\s\S]*?)<\/head>/i)?.[1];
  const body = markup.match(/<body>\s*([\s\S]*?)<\/body>/i)?.[1];
  if (!head || !body || /<meta\b[^>]*\bhttp-equiv\s*=\s*(?:["']refresh["']|refresh[\s/>])/i.test(head)) return false;

  const links = [...head.matchAll(/<link\b[^>]*\brel\s*=\s*(?:["']canonical["']|canonical[\s/>])[^>]*>/gi)];
  if (links.length !== 1 || links[0][0] !== `<link rel="canonical" href="${url}">`) return false;

  const articles = [...body.matchAll(/<article class="post post-show">([\s\S]*?)<\/article>/g)];
  if (articles.length !== 1) return false;
  const article = articles[0][1];
  if (!/^\s*<header>\s*<h1>\s*[^<\s][\s\S]*?<\/h1>/.test(article)) return false;
  const postBody = article.match(/<\/header>([\s\S]*?)<footer class="post-footer post-show-footer">[\s\S]+<\/footer>\s*$/)?.[1];
  const text = postBody?.replace(/<[^>]*>|&nbsp;|&#(?:160|xA0);/gi, ' ').replace(/\s+/g, ' ').trim();
  return Boolean(text)
    && !/\b(?:log|sign) in to (?:read|view)\b/i.test(text)
    && !/\b(?:this|the) (?:post|thread|discussion) (?:is (?:private|unavailable)|has been (?:removed|deleted))\b/i.test(text);
}

export async function inspectStaticDiscussion(entry, fetchImpl = publicRepoFetch) {
  // Reddit requires approved OAuth access to its Data API. The pilot has no Reddit access configured.
  if (entry?.source !== 'FanFare' || typeof entry.url !== 'string' || !fanfareThreadUrl.test(entry.url)) return false;

  try {
    const url = new URL(entry.url).href;
    if (url !== entry.url) return false;
    const signal = AbortSignal.timeout(2500);
    const response = await fetchImpl(url, {
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal,
      headers: { Accept: 'text/html', 'User-Agent': 'atproto-media' },
    });
    const { headers } = response;
    if (response.status !== 200 || response.redirected || (response.url && response.url !== url)
      || !/^text\/html(?:\s*;|$)/i.test(headers.get('content-type') ?? '')
      || headers.has('location') || headers.has('www-authenticate') || headers.has('cf-mitigated')
      || (headers.get('age') ?? '0') !== '0') {
      void response.body?.cancel().catch(() => {});
      return false;
    }
    const html = await response.text();
    return !signal.aborted && confirmsFanFareThread(html, url);
  } catch {
    return false;
  }
}
