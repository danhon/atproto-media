// Experimental server-side compiler for the fictional studies only.
import { generate, lexer, parse, walk } from 'css-tree';

const words = text => new Set(text.trim().split(/\s+/));
const hooks = words(`
  main header footer section article figure figcaption img h1 h2 span a b p ol li small
  #schedule #episode #thread .menu .letter .stamp .identity .boundary .author .signed
  .badges .cta .return
`);
const properties = words(`
  align-items align-self aspect-ratio background background-image border border-block
  border-bottom border-color border-image border-left border-radius border-top box-shadow
  clip-path color content counter-increment counter-reset display flex flex-direction
  float font font-family font-size font-style font-weight gap grid-template-areas
  grid-template-columns height justify-content left letter-spacing margin margin-bottom
  margin-inline margin-right margin-top max-width object-fit object-position order
  outline outline-offset overflow overflow-wrap padding padding-left position text-align
  text-decoration text-shadow text-transform top transform width -webkit-text-stroke
`);
const functions = words(`
  clamp min linear-gradient repeating-linear-gradient radial-gradient counter polygon
  repeat rotate translate var
`);
const variables = new Map([
  ['--width', 'width'], ['--gap', 'gap'], ['--ink', 'color'],
  ['--out', 'box-shadow'], ['--in', 'box-shadow'], ['--panel', 'box-shadow'],
  ['--alloy', 'background'], ['--glow', 'background'],
]);
const decoration = new Set(['', ' ▊', '[', '] ', '▤ ', '▣ ', '► ', '✿ ']);
const pseudo = words(':first-child :hover :active :nth-child(even) ::before ::after ::first-letter');
const limits = new Map([['px', 120], ['em', 4], ['rem', 6], ['fr', 5], ['vw', 12], ['deg', 360]]);

class Rejected extends Error {}
function requireRule(condition, message) {
  if (!condition) throw new Rejected(message);
}

function scoped(selector, scope) {
  const nodes = selector.children.toArray();
  const start = generate(nodes[0]);
  let output = ':where(' + scope + ') ';
  if (start === '[data-club]' || start === ':where([data-club])') {
    output = start === '[data-club]' ? '[data-club]:where(' + scope + ')' : output.trim();
    nodes.shift();
  }
  requireRule(nodes.length < 12, 'Simplify the selector.');
  for (const node of nodes) {
    const token = generate(node);
    const allowed = node.type === 'Combinator' ? [' ', '>'].includes(token)
      : node.type.startsWith('Pseudo') ? pseudo.has(token)
      : hooks.has(token) || (token === '*' && generate(selector) === '.badges>*');
    requireRule(allowed, 'Use club hooks, descendants and child selectors only.');
    output += token;
  }
  return output;
}

function checkDimension(node, property) {
  const value = Number(node.value);
  let limit = limits.get(node.unit);
  if (node.unit === 'px' && ['background', 'width', 'max-width', 'grid-template-columns'].includes(property)) limit = 1200;
  if (node.unit === 'rem' && property === 'max-width') limit = 48;
  requireRule(Math.abs(value) <= limit, 'Reduce the length or use a supported unit.');
  if (value < 0) {
    requireRule((property === 'transform' && node.unit === 'deg' && value >= -10)
      || (property === 'letter-spacing' && node.unit === 'em' && value >= -0.1)
      || (property === 'margin' && node.unit === 'em' && value >= -1)
      || (property === 'margin-top' && node.unit === 'rem' && value >= -3)
      || (property === 'box-shadow' && node.unit === 'px' && value >= -10),
    'Reduce the overlap or use positive lengths.');
  }
}

function checkValue(value, property, skin, bindings) {
  requireRule(value.type === 'Value' && value.children.size, 'Supply a property value.');
  let nodes = 0;
  walk(value, (node, item, list) => {
    requireRule(++nodes <= 100, 'Simplify this value.');
    switch (node.type) {
      case 'Value': case 'Operator': case 'Hash': break;
      case 'Identifier':
        requireRule(/^[a-zA-Z][a-zA-Z-]*$/.test(node.name), 'Use a simple keyword.');
        break;
      case 'Dimension': checkDimension(node, property); break;
      case 'Percentage':
        requireRule(Number(node.value) <= 100 && Number(node.value) >= (property === 'transform' ? -5 : 0),
          'Use a percentage within range.');
        break;
      case 'Number':
        requireRule(Number(node.value) >= 0 && Number(node.value) <= (property.startsWith('font') ? 900 : 10),
          'Use a smaller number.');
        break;
      case 'String':
        requireRule((property === 'content' && decoration.has(node.value))
          || (property.startsWith('font') && ['Times New Roman', 'Courier New', 'Arial Black'].includes(node.value))
          || (property === 'grid-template-areas' && /^(top|menu|letter|art|foot|episode|dates|badges)( (top|menu|letter|art|foot|episode|dates|badges)){0,4}$/.test(node.value)),
        'Use a known font, grid area or decorative symbol.');
        break;
      case 'Url':
        requireRule(property === 'background' && skin === 'orbit' && node.value === 'stars.svg',
          'Use the approved Orbital 9 star tile only.');
        node.value = '/assets/stars.svg';
        break;
      case 'Function': {
        requireRule(functions.has(node.name), 'Use an approved CSS function.');
        const args = generate(node);
        if (node.name === 'var') {
          const name = node.children.first?.name;
          const binding = bindings?.get(name);
          requireRule(binding && args === 'var(' + name + ')', 'Use a previously declared, typed club variable without a fallback.');
          requireRule(name === '--ink' || variables.get(name) === property,
            'Use background and shadow variables only in their declared property.');
          // Copy parsed tokens, then validate the complete expanded declaration.
          list.replace(item, binding.children.copy());
          return walk.skip;
        }
        if (node.name === 'counter') requireRule(args === 'counter(keys)', 'Use the menu counter.');
        if (node.name === 'repeat') requireRule(/^repeat\([1-5],1fr\)$/.test(args), 'Repeat up to five grid columns.');
        if (node.name === 'translate') requireRule(args === 'translate(-3%,4px)', 'Use the small ClubWare offset.');
        if (node.name === 'rotate') requireRule(/^rotate\(-?[0-9]deg\)$/.test(args), 'Keep rotation under ten degrees.');
        break;
      }
      default: throw new Rejected('Unsupported value syntax.');
    }
  });
  const text = generate(value);
  requireRule(text.length <= 600 && lexer.matchProperty(property, value).matched,
    'Check the syntax and length of this property.');
  return text;
}

function declarations(rule, state) {
  const selectors = rule.prelude.children.toArray();
  const head = selectors.map(selector => scoped(selector, state.scope)).join(',');
  const original = generate(rule.prelude);
  const lines = [];
  for (const entry of rule.block.children) {
    state.line = entry.loc?.start.line;
    requireRule(entry.type === 'Declaration' && !entry.important && ++state.count <= 300,
      'Use up to 300 declarations without nesting or !important.');
    const { property, value } = entry;
    if (variables.has(property)) {
      const layout = property === '--width' || property === '--gap';
      requireRule(layout ? ['[data-club] main', ':where([data-club]) main'].includes(original)
        : original === '[data-club]' && !state.media && !state.bindings.has(property),
      'Define layout variables on main and other variables once on the club root.');
      const text = checkValue(value, variables.get(property), state.skin);
      if (layout) {
        requireRule(property === '--width' ? /^\d+px$/.test(text) : /^(0|\d{1,2}px)$/.test(text),
          'Set the layout width and gap in pixels.');
        lines.push(property + ':' + text);
      } else state.bindings.set(property, value);
      continue;
    }
    requireRule(properties.has(property), 'Choose a supported visual property.');
    const text = checkValue(value, property, state.skin, state.bindings);
    const checks = {
      position: (original === 'figcaption' && text === 'absolute')
        || (['figure', 'header'].includes(original) && text === 'relative'),
      left: original === 'figcaption' && ['1em', '.25em', '0.25em'].includes(text),
      top: original === 'figcaption' && ['1em', '.25em', '0.25em'].includes(text),
      display: ['inline-block', 'block', 'flex', 'grid'].includes(text),
      overflow: original === 'figure' && text === 'hidden',
      'clip-path': ['.letter', '.badges::before'].includes(original) && text.startsWith('polygon('),
      content: selectors.every(selector => /::(before|after)$/.test(generate(selector))) &&
        value.children.toArray().every(child => child.type === 'String' || generate(child) === 'counter(keys)'),
      'counter-increment': original === '.menu a::before' && text === 'keys',
      'counter-reset': original === '.menu' && text === 'keys',
    };
    requireRule(!Object.hasOwn(checks, property) || checks[property], 'Use decoration and positioning only on their documented hooks.');
    lines.push(property + ':' + text);
  }
  return lines.length ? head + '{' + lines.join(';') + '}' : '';
}

function rules(block, state) {
  let output = '';
  for (const node of block.children) {
    state.line = node.loc?.start.line;
    if (node.type === 'Rule' && node.prelude.type === 'SelectorList') {
      output += declarations(node, state);
    } else {
      requireRule(!state.media && node.type === 'Atrule' && node.name === 'media' && node.block &&
        node.prelude && /^\((min|max)-width:\d{3,4}px\)( and \((min|max)-width:\d{3,4}px\))?$/.test(generate(node.prelude)),
      'Use a single level of width media queries.');
      state.media = true;
      output += '@media ' + generate(node.prelude) + '{' + rules(node.block, state) + '}';
      state.media = false;
    }
  }
  return output;
}

export function compile(source, skin) {
  const state = { skin, bindings: new Map(), count: 0, line: 1 };
  try {
    requireRule(typeof source === 'string' && Buffer.byteLength(source) <= 8192, 'Use a stylesheet under 8 KiB.');
    requireRule(typeof skin === 'string' && /^[a-z]{1,12}$/.test(skin), 'Choose a known design.');
    state.scope = '[data-club][data-edition="' + skin + '"]';
    requireRule(!/[\\<\0]/.test(source), 'Avoid escapes or markup.');
    const tree = parse(source, { positions: true, parseCustomProperty: true,
      onParseError() { throw new Rejected('Correct malformed CSS.'); } });
    const css = rules(tree, state);
    requireRule(css && css.length < 32_768, 'Supply a nonempty, compact stylesheet.');
    return { css };
  } catch (error) {
    return { error: 'Line ' + state.line + '. ' + (error instanceof Rejected ? error.message : 'Correct malformed CSS.') };
  }
}
