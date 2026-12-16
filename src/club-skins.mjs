// Only reviewed designs bundled with TV Club can be published.
export const clubSkins = Object.freeze({
  standard: 'Standard appearance',
  dialup: 'Night Shift',
  iris: 'Glass Garden',
});

export const isClubSkin = id => typeof id === 'string' && Object.hasOwn(clubSkins, id);
