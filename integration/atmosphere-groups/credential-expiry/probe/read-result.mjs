// A successful list RPC is not evidence of a readable Post by itself.
export function served({route, result}) {
  if (route === 'address') return result === 'served';
  if (route === 'credential') return /^issued lifetime [1-9]\d*s$/.test(result);
  if (route === 'address-list') return /^served [1-9]\d*$/.test(result);
  if (route !== 'index' || !result.startsWith('served {')) return false;
  const found = JSON.parse(result.slice(7));
  return found.oldKai === true && found.oldSam === true &&
    Object.values(found).every(present => present === true);
}

// Do not confuse expiration of authentication on a new request with
// losing access. Fail closed on responses outside the measured protocol.
export function refused({ route, client, result }) {
  if (route === 'index') return result === '401 NotAuthorized';
  if (route === 'credential') return result === 'authorizeSpaceSync 400 SpaceNotFound';
  if (route !== 'address' && route !== 'address-list') return false;
  if (client === 'retained-lib') return result === '400 SpaceNotFound';
  return client === 'retained-raw' && ['401 CredentialRevoked', '401 JwtExpired'].includes(result);
}
