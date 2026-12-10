// Small helpers used by the screens generated from the design files.

/** Turn a CSS declaration string ("a: b; --c: d") or style object into a React style object. */
export function __css(value) {
  if (value == null || value === false) return undefined;
  if (typeof value === 'object') return value;
  const out = {};
  let depth = 0;
  let quote = null;
  let cur = '';
  const decls = [];
  for (const ch of String(value)) {
    if (quote) { if (ch === quote) quote = null; cur += ch; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ';' && depth === 0) { decls.push(cur); cur = ''; continue; }
    cur += ch;
  }
  decls.push(cur);
  for (const d of decls) {
    const i = d.indexOf(':');
    if (i < 0) continue;
    let k = d.slice(0, i).trim();
    const v = d.slice(i + 1).trim();
    if (!k) continue;
    if (!k.startsWith('--')) {
      if (k.startsWith('-ms-')) k = k.slice(1);
      k = k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    }
    out[k] = v;
  }
  return out;
}

/** A value a <sc-for> loops over. */
export function __list(value) {
  if (Array.isArray(value)) return value;
  if (value == null || value === false) return [];
  if (typeof value === 'number') return Array.from({ length: value }, (_, i) => i);
  if (typeof value[Symbol.iterator] === 'function') return Array.from(value);
  return [];
}

/** A value interpolated into an attribute string. */
export function __s(value) {
  return value == null ? '' : String(value);
}

/** A value rendered as text. */
export function __t(value) {
  if (value == null || typeof value === 'boolean') return '';
  if (typeof value === 'object' && !Array.isArray(value) && !('$$typeof' in value)) return String(value);
  return value;
}
