const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const defaultImage = { path: '/og/episode.png', alt: 'Episode threads over an abstract indigo landscape' };

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => entities[character]);
}

export function shareMetadata({ canonical, title, description, siteName = 'ATProto Media', image = defaultImage }) {
  const imageUrl = new URL(image.path, canonical).href;
  return `<meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${escapeHtml(canonical)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${escapeHtml(siteName)}">
  <meta property="og:locale" content="en_US">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:image" content="${escapeHtml(imageUrl)}">
  ${imageUrl.startsWith('https://') ? `<meta property="og:image:secure_url" content="${escapeHtml(imageUrl)}">` : ''}
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${escapeHtml(image.alt)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}">
  <meta name="twitter:image:alt" content="${escapeHtml(image.alt)}">`;
}
