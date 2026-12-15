// Shared URL vocabulary for the local gallery and renderer comparisons.
export const skins = ['standard', 'dialup', 'cutup', 'orbit', 'desk', 'liquid', 'block', 'iris'];
export const views = ['home', 'schedule', 'episode', 'threads', 'discussion', 'reply', 'member'];
export const states = ['member', 'guest', 'unauthorized', 'spoiler', 'revoked'];
export const modes = ['published', 'preview'];
export const scenarios = ['normal', 'missing', 'invalid', 'overlay', 'misleading', 'expensive', 'blocked-asset', 'invalid-asset'];

const choices = { skin: skins, view: views, state: states, mode: modes, pair: ['off', 'a', 'b'], scenario: scenarios };

export function parseInput(params) {
  const input = {};
  for (const [key, values] of Object.entries(choices)) {
    const value = params.get(key) ?? values[0];
    if (!values.includes(value)) return null;
    input[key] = value;
  }
  input.standard = params.get('standard') === '1';
  return input;
}

export function href(input, overrides = {}) {
  const selection = { ...input, ...overrides };
  const params = new URLSearchParams();
  for (const [key, values] of Object.entries(choices)) {
    if (selection[key] !== undefined && selection[key] !== values[0]) params.set(key, selection[key]);
  }
  if (selection.standard) params.set('standard', '1');
  return '/club' + (params.size ? '?' + params : '') + (selection.view === 'reply' ? '#message-2' : '');
}

// This reference renderer only has trusted, bundled designs. The two
// prototypes must make their own policy decisions for the same inputs.
export function effectiveSkin(input) {
  return input.standard || ['unauthorized', 'revoked'].includes(input.state)
    || (input.scenario && input.scenario !== 'normal') ? 'standard' : input.skin;
}
