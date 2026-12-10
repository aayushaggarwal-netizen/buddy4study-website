#!/usr/bin/env node
/**
 * Converts the Claude Design canvas files in /design (*.dc.html) into
 * React client components in /src/screens and /src/components.
 *
 * Each design file has three parts:
 *   <helmet>   – page CSS            → a React 19 hoisted <style>
 *   <x-dc>     – the markup template → JSX
 *   <script type="text/x-dc">        – a `class Component extends DCLogic`
 *                                      → a React class component
 *
 * Template syntax handled:
 *   {{a.b}}                      dotted lookups (into renderVals() or loop vars)
 *   <sc-for list as>             → Array.map
 *   <sc-if value>                → conditional
 *   <dc-import name="X" ...>     → <X ... /> (kebab props → camelCase)
 *
 * Run with: npm run convert
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseDocument } from 'htmlparser2';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DESIGN = path.join(ROOT, 'design');
const OUT_SCREENS = path.join(ROOT, 'src/screens');
const OUT_COMPONENTS = path.join(ROOT, 'src/components');

/** Shared pieces of UI that other pages import with <dc-import>. */
const COMPONENTS = new Set(['PublicHeader', 'PublicFooter', 'AppSidebar', 'AppTopbar']);

/** Design file → URL path. */
export function routeFor(name) {
  if (name === 'Main') return '/';
  if (name === 'MainGenZ') return '/genz';
  return '/' + name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/** Uploaded design assets → files in /public. */
const ASSETS = {
  'ds/buddy4study/assets/b4s-logo.png': '/b4s-logo.png',
  '/_blob/01523a8c4ae4755db451201c367de44e': '/images/sparky-thumbs-up.png',
  '/_blob/29db35c34e8d9595789db50a154c4b7a': '/images/sparky-ai.png',
  '/_blob/7976792dbb44149ea6c65b1bb9903b9f': '/images/sparky-wave.png',
  '/_blob/2d1f11aa8ee2da2fc6aed7db66ed7c2b': '/images/sparky-calculator.png',
};

const warnings = [];

/**
 * Small, explicit edits to the design markup before conversion: places where
 * the design shows sample data that the backend now provides.
 */
const PATCHES = {
  AppTopbar: [['>Ananya Sharma<', '>{{__user.name}}<'], ['>B4S-203050<', '>{{__user.id}}<']],
  PublicHeader: [['>Ananya Sharma<', '>{{__user.name}}<']],
};

function rewriteLinks(text) {
  let out = text.replace(/\b([A-Z][A-Za-z0-9]*)\.dc\.html/g, (_, n) => routeFor(n));
  // "/#hash" from "Main.dc.html#hash" is fine; "/about#x" too.
  for (const [from, to] of Object.entries(ASSETS)) out = out.split(from).join(to);
  return out;
}

// ---------------------------------------------------------------- JSX helpers

const ATTR_MAP = {
  class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly',
  maxlength: 'maxLength', minlength: 'minLength', colspan: 'colSpan', rowspan: 'rowSpan',
  autocomplete: 'autoComplete', autofocus: 'autoFocus', inputmode: 'inputMode',
  enterkeyhint: 'enterKeyHint', contenteditable: 'contentEditable', spellcheck: 'spellCheck',
  novalidate: 'noValidate', datetime: 'dateTime', srcset: 'srcSet', crossorigin: 'crossOrigin',
  'accept-charset': 'acceptCharset', 'http-equiv': 'httpEquiv', 'xlink:href': 'xlinkHref',
  'xml:space': 'xmlSpace', frameborder: 'frameBorder', allowfullscreen: 'allowFullScreen',
  cellpadding: 'cellPadding', cellspacing: 'cellSpacing', usemap: 'useMap', enctype: 'encType',
  formaction: 'formAction', playsinline: 'playsInline', referrerpolicy: 'referrerPolicy',
};
const DROP_ATTRS = new Set(['xmlns:xlink']);
const BOOL_ATTRS = new Set(['disabled', 'checked', 'selected', 'readonly', 'required', 'multiple',
  'hidden', 'autofocus', 'novalidate', 'open', 'muted', 'autoplay', 'loop', 'controls', 'playsinline',
  'allowfullscreen', 'default', 'inert', 'reversed']);
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'source', 'track', 'wbr']);
const NO_TEXT_CHILDREN = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'colgroup', 'select',
  'svg', 'g', 'defs', 'clipPath', 'linearGradient', 'radialGradient', 'mask']);

function jsxAttrName(name) {
  if (ATTR_MAP[name]) return ATTR_MAP[name];
  if (name.startsWith('aria-') || name.startsWith('data-')) return name;
  if (/^on[A-Z]/.test(name)) return name;
  if (name.includes('-') || name.includes(':')) {
    return name.replace(/[-:]([a-z])/g, (_, c) => c.toUpperCase());
  }
  return name;
}

function camelCssProp(p) {
  if (p.startsWith('--')) return p;
  if (p.startsWith('-ms-')) p = p.slice(1);
  return p.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

/** Split a CSS declaration list on ; outside quotes/parens. */
export function splitDecls(s) {
  const out = [];
  let depth = 0, quote = null, cur = '';
  for (const ch of s) {
    if (quote) { if (ch === quote) quote = null; cur += ch; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ';' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map((d) => d.trim()).filter(Boolean);
}

function staticStyleObject(s) {
  const entries = [];
  for (const d of splitDecls(s)) {
    const i = d.indexOf(':');
    if (i < 0) continue;
    const k = d.slice(0, i).trim();
    const val = d.slice(i + 1).trim();
    entries.push(`${JSON.stringify(camelCssProp(k))}: ${JSON.stringify(val)}`);
  }
  return `{ ${entries.join(', ')} }`;
}

const HOLE_RE = /\{\{\s*([^}]*?)\s*\}\}/g;

class Scope {
  constructor(vars = new Map()) { this.vars = vars; }
  with(name, alias) { const m = new Map(this.vars); m.set(name, alias); return new Scope(m); }
}

function holeExpr(path, scope) {
  const p = path.trim();
  if (p === '') return 'undefined';
  if (/^(true|false|null|undefined)$/.test(p)) return p;
  if (/^-?\d+(\.\d+)?$/.test(p)) return p;
  if (/^(['"]).*\1$/.test(p)) return p;
  if (!/^[\w$]+(\.[\w$]+)*$/.test(p)) {
    warnings.push(`Unsupported hole expression {{${p}}}`);
    return 'undefined';
  }
  const [head, ...rest] = p.split('.');
  const base = scope.vars.has(head) ? scope.vars.get(head) : `$v.${head}`;
  return base + rest.map((r) => `?.${r}`).join('');
}

/** For a string containing holes, return a JS template-literal expression. */
function interpExpr(s, scope) {
  let out = '`';
  let last = 0;
  for (const m of s.matchAll(HOLE_RE)) {
    out += s.slice(last, m.index).replace(/[`\\$]/g, (c) => '\\' + c);
    out += '${' + `__s(${holeExpr(m[1], scope)})` + '}';
    last = m.index + m[0].length;
  }
  out += s.slice(last).replace(/[`\\$]/g, (c) => '\\' + c) + '`';
  return out;
}

function wholeHole(s) {
  const m = /^\s*\{\{\s*([^}]*?)\s*\}\}\s*$/.exec(s);
  return m ? m[1] : null;
}

function attrsToJsx(el, scope, tag) {
  const out = [];
  const attrs = { ...el.attribs };
  const hasHandler = Object.keys(attrs).some((a) => /^on(Change|Input)$/.test(a));
  for (let [name, raw] of Object.entries(attrs)) {
    if (name.startsWith('hint-') || DROP_ATTRS.has(name)) continue;
    let value = raw;
    if (name === 'href' || name === 'src' || name === 'action') value = rewriteLinks(value);
    let jsxName = jsxAttrName(name);

    // Uncontrolled form fields: static value/checked become defaults.
    const isField = tag === 'input' || tag === 'textarea' || tag === 'select';
    const hasHole = HOLE_RE.test(value); HOLE_RE.lastIndex = 0;
    if (isField && !hasHole && !hasHandler) {
      if (name === 'value') jsxName = 'defaultValue';
      if (name === 'checked') jsxName = 'defaultChecked';
    }
    if (tag === 'option' && name === 'selected') continue; // handled on the <select>

    if (name === 'style') {
      if (!hasHole) out.push(`style={${staticStyleObject(value)}}`);
      else {
        const w = wholeHole(value);
        out.push(`style={__css(${w !== null ? holeExpr(w, scope) : interpExpr(value, scope)})}`);
      }
      continue;
    }
    const w = wholeHole(value);
    if (w !== null) { out.push(`${jsxName}={${holeExpr(w, scope)}}`); continue; }
    if (hasHole) { out.push(`${jsxName}={${interpExpr(value, scope)}}`); continue; }
    if (value === '' && BOOL_ATTRS.has(name)) { out.push(jsxName); continue; }
    out.push(`${jsxName}={${JSON.stringify(value)}}`);
  }
  // <select> with a statically selected <option>
  if (tag === 'select' && !('value' in attrs)) {
    const opt = (el.children || []).find((c) => c.type === 'tag' && c.name === 'option' && 'selected' in c.attribs);
    if (opt) {
      const v = opt.attribs.value ?? textOf(opt);
      out.push(`defaultValue={${JSON.stringify(v)}}`);
    }
  }
  return out;
}

function textOf(node) {
  if (node.type === 'text') return node.data;
  return (node.children || []).map(textOf).join('');
}

let loopCounter = 0;

function textToJsx(text, scope) {
  if (!text) return '';
  if (!HOLE_RE.test(text)) { HOLE_RE.lastIndex = 0; return `{${JSON.stringify(text)}}`; }
  HOLE_RE.lastIndex = 0;
  let out = '';
  let last = 0;
  for (const m of text.matchAll(HOLE_RE)) {
    const before = text.slice(last, m.index);
    if (before) out += `{${JSON.stringify(before)}}`;
    out += `{__t(${holeExpr(m[1], scope)})}`;
    last = m.index + m[0].length;
  }
  const after = text.slice(last);
  if (after) out += `{${JSON.stringify(after)}}`;
  return out;
}

function childrenToJsx(nodes, scope, parentTag, ctx) {
  let out = '';
  for (const n of nodes) {
    if (n.type === 'text') {
      if (NO_TEXT_CHILDREN.has(parentTag) && !n.data.trim()) continue;
      out += textToJsx(n.data, scope);
    } else if (n.type === 'tag' || n.type === 'script' || n.type === 'style') {
      out += nodeToJsx(n, scope, ctx, parentTag);
    }
    // comments dropped
  }
  return out;
}

function nodeToJsx(el, scope, ctx, parentTag) {
  const tag = el.name;
  if (tag === 'sc-for') {
    const list = wholeHole(el.attribs.list || '') ?? '';
    const as = el.attribs.as || 'item';
    const alias = `_${as}${loopCounter++}`;
    const idx = `_i${loopCounter++}`;
    let inner = scope.with(as, alias).with('$index', idx);
    const body = childrenToJsx(el.children, inner, parentTag, ctx);
    return `{__list(${holeExpr(list, scope)}).map((${alias}, ${idx}) => (<React.Fragment key={${idx}}>${body}</React.Fragment>))}`;
  }
  if (tag === 'sc-if') {
    const cond = wholeHole(el.attribs.value || '') ?? 'false';
    const body = childrenToJsx(el.children, scope, parentTag, ctx);
    return `{${holeExpr(cond, scope)} ? (<>${body}</>) : null}`;
  }
  if (tag === 'dc-import') {
    const comp = el.attribs.name;
    ctx.imports.add(comp);
    const props = [];
    for (const [k, v] of Object.entries(el.attribs)) {
      if (k === 'name' || k.startsWith('hint-')) continue;
      const pk = k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      const w = wholeHole(v);
      if (w !== null) props.push(`${pk}={${holeExpr(w, scope)}}`);
      else if (HOLE_RE.test(v)) { HOLE_RE.lastIndex = 0; props.push(`${pk}={${interpExpr(v, scope)}}`); }
      else props.push(`${pk}={${JSON.stringify(v)}}`);
    }
    return `<${comp} ${props.join(' ')} />`;
  }
  if (tag === 'style') {
    return `<style dangerouslySetInnerHTML={{ __html: ${JSON.stringify(textOf(el))} }} />`;
  }
  if (tag === 'script') {
    warnings.push(`Dropped inline <script> in ${ctx.name}`);
    return '';
  }
  if (/[A-Z]/.test(tag) && !['clipPath', 'linearGradient', 'radialGradient', 'foreignObject', 'textPath', 'feGaussianBlur', 'feOffset', 'feMerge', 'feMergeNode', 'feColorMatrix', 'feBlend', 'feFlood', 'feComposite'].includes(tag)) {
    warnings.push(`Unexpected tag <${tag}> in ${ctx.name}`);
  }
  if (tag.includes('-')) warnings.push(`Custom element <${tag}> in ${ctx.name}`);

  const attrs = attrsToJsx(el, scope, tag);
  // <a href="/route"> internal links use next/link
  let jsxTag = tag;
  const href = el.attribs.href;
  if (tag === 'a' && href && !HOLE_RE.test(href)) {
    const h = rewriteLinks(href);
    if (h.startsWith('/') && !h.startsWith('//')) { jsxTag = 'Link'; ctx.usesLink = true; }
  }
  HOLE_RE.lastIndex = 0;

  if (tag === 'textarea') {
    const txt = textOf(el);
    if (txt && !attrs.some((a) => a.startsWith('value=') || a.startsWith('defaultValue='))) {
      attrs.push(`defaultValue={${JSON.stringify(txt)}}`);
    }
    return `<textarea ${attrs.join(' ')} />`;
  }
  if (VOID.has(tag) || !el.children || el.children.length === 0) {
    return `<${jsxTag} ${attrs.join(' ')} />`;
  }
  const kids = childrenToJsx(el.children, scope, tag, ctx);
  return `<${jsxTag} ${attrs.join(' ')}>${kids}</${jsxTag}>`;
}

// ---------------------------------------------------------------- per file

function findAll(node, pred, acc = []) {
  if (pred(node)) acc.push(node);
  for (const c of node.children || []) findAll(c, pred, acc);
  return acc;
}

function convertFile(file) {
  const name = path.basename(file, '.dc.html');
  let src = fs.readFileSync(file, 'utf8');
  for (const [from, to] of PATCHES[name] || []) {
    if (!src.includes(from)) warnings.push(`${name}: patch target not found: ${from}`);
    src = src.split(from).join(to);
  }
  const doc = parseDocument(src, {
    lowerCaseAttributeNames: false,
    lowerCaseTags: false,
    recognizeSelfClosing: true,
    decodeEntities: true,
  });
  const title = textOf(findAll(doc, (n) => n.name === 'title')[0] || { type: 'text', data: name }).trim();
  const xdc = findAll(doc, (n) => n.name === 'x-dc')[0];
  if (!xdc) throw new Error(`${name}: no <x-dc>`);
  const helmet = (xdc.children || []).find((n) => n.name === 'helmet');
  const css = helmet
    ? findAll(helmet, (n) => n.name === 'style').map(textOf).join('\n')
    : '';
  const scriptEl = findAll(doc, (n) => n.name === 'script' && n.attribs?.type === 'text/x-dc')[0];
  let logic = scriptEl ? textOf(scriptEl) : 'class Component extends DCLogic { renderVals() { return {}; } }';

  const ctx = { name, imports: new Set(), usesLink: false };
  const body = (xdc.children || []).filter((n) => n.name !== 'helmet');
  const jsx = childrenToJsx(body, new Scope(), 'div', ctx).trim();

  // Logic class → React class component
  logic = rewriteLinks(logic);
  // The screens' localStorage goes through the session bridge, which saves
  // the student's details on their account (see src/lib/session.js).
  logic = logic.replace(/\blocalStorage\b/g, 'b4sStorage');
  if (!/class Component extends DCLogic\s*\{/.test(logic)) throw new Error(`${name}: no DCLogic class`);
  logic = logic.replace(/class Component extends DCLogic\s*\{/, `class ${name} extends React.Component {\n  state = {};`);
  // Helper logic classes (e.g. Matches reuses other screens' data). Keep their
  // names, which the design code looks up, through minification.
  const helpers = [...logic.matchAll(/class (\w+) extends DCLogic\s*\{/g)].map((m) => m[1]);
  logic = logic.replace(/extends DCLogic\s*\{/g, 'extends React.Component {\n  state = {};');
  if (helpers.length) {
    logic += '\n' + helpers.map((h) => `Object.defineProperty(${h}, 'name', { value: ${JSON.stringify(h)} });`).join('\n');
  }

  const isComponent = COMPONENTS.has(name);
  const importLines = [...ctx.imports].sort().map((c) =>
    COMPONENTS.has(name) ? `import ${c} from './${c}';` : `import ${c} from '@/components/${c}';`);

  const hasOverride = fs.existsSync(path.join(ROOT, 'src/overrides', `${name}.js`));
  const code = `'use client';
/* eslint-disable */
// Generated from design/${name}.dc.html by scripts/convert-design.mjs — do not edit by hand.
// Edit the design file and run \`npm run convert\` instead.
import React from 'react';
${ctx.usesLink ? "import Link from 'next/link';\n" : ''}import { __css, __list, __s, __t } from '@/lib/dc-runtime';
import { b4sStorage, userView as __userView } from '@/lib/session';
${hasOverride ? `import __override from '@/overrides/${name}';\n` : ''}${importLines.join('\n')}

const CSS = ${JSON.stringify(css)};

${logic.trim()}

${name}.prototype.render = function render() {
  const $v = { ...((this.renderVals && this.renderVals()) || {}), __user: __userView() };
  return (
    <>
      ${css ? `<style href="dc-${name}" precedence="dc">{CSS}</style>` : ''}
      ${jsx}
    </>
  );
};

${hasOverride ? `__override(${name});\n\n` : ''}export default ${name};
`;
  const outDir = isComponent ? OUT_COMPONENTS : OUT_SCREENS;
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, `${name}.jsx`), code);
  return { name, title, isComponent };
}

// ---------------------------------------------------------------- pages

function writeRoute({ name, title }) {
  const route = routeFor(name);
  const dir = path.join(ROOT, 'src/app', route === '/' ? '' : route.slice(1));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'page.jsx'), `// Generated by scripts/convert-design.mjs
import ScreenGate from '@/lib/ScreenGate';
import Screen from '@/screens/${name}';

export const metadata = { title: ${JSON.stringify(title)} };

export default function Page() {
  return (
    <ScreenGate>
      <Screen />
    </ScreenGate>
  );
}
`);
  return { route, name, title };
}

const files = fs.readdirSync(DESIGN).filter((f) => f.endsWith('.dc.html')).sort();
const results = files.map((f) => convertFile(path.join(DESIGN, f)));
const routes = results.filter((r) => !r.isComponent).map(writeRoute);

fs.writeFileSync(path.join(ROOT, 'src/lib/routes.json'), JSON.stringify(routes, null, 2) + '\n');
console.log(`Converted ${results.length} files, ${routes.length} routes.`);
for (const w of new Set(warnings)) console.warn('warn:', w);
