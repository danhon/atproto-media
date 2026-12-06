export const clubManifestPath = '/manifest.webmanifest';

const theme = '#111512';
const assetRoot = '/tvclub/v1';

export const clubPwaAssets = new Map([
  ['/tvclub-worker.js', 'text/javascript; charset=utf-8'],
  [`${assetRoot}/pwa.js`, 'text/javascript; charset=utf-8'],
  [`${assetRoot}/offline.html`, 'text/html; charset=utf-8'],
  [`${assetRoot}/offline.css`, 'text/css; charset=utf-8'],
  [`${assetRoot}/icon-180.png`, 'image/png'],
  [`${assetRoot}/icon-192.png`, 'image/png'],
  [`${assetRoot}/icon-512.png`, 'image/png'],
  [`${assetRoot}/icon-license.txt`, 'text/plain; charset=utf-8'],
]);

export function clubManifest(startUrl) {
  return {
    id: startUrl,
    name: 'TV Club',
    short_name: 'TV Club',
    start_url: startUrl,
    scope: '/',
    display: 'standalone',
    background_color: theme,
    theme_color: theme,
    icons: [192, 512].map(size => ({ src: `${assetRoot}/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png' })),
  };
}

export function clubPwaHead(clubRoot = '') {
  return `<meta name="theme-color" content="${theme}">
<link rel="manifest" href="${clubRoot}${clubManifestPath}">
<link rel="apple-touch-icon" sizes="180x180" href="${assetRoot}/icon-180.png">
<script src="${assetRoot}/pwa.js" defer></script>`;
}
