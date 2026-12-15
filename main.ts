import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

// Flatten a JSON array of objects into a dotted-column CSV table.
// Plain JavaScript in a .ts file: Node 22 runs it as-is.

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const files = readdirSync(inDir);
let name = '';
for (let i = 0; i < files.length; i++) {
  if (files[i].endsWith('.in')) { name = files[i]; break; }
}
const rows = JSON.parse(readFileSync(inDir + '/' + name, 'utf8'));

// Quote a CSV field exactly when it holds a comma, quote, LF or CR,
// doubling any inner quotes.
const NEED = /[,"\n\r]/;
function esc(s) {
  return NEED.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
}

// Column trie: each node is one dotted column name, reached by walking
// key segments. A key holding dots is split into segments, so {"a.b":1}
// and {"a":{"b":2}} land on the same node and share a column. Children
// maps have no prototype, so keys like __proto__ and constructor are
// ordinary entries. Walking the trie avoids rebuilding and re-hashing
// the full dotted name for every leaf of every row; the full name is
// built once, when a node is created. A node gets a column id the first
// time a leaf (non-object) value lands on it, so an empty object names
// no column, while null still names one.
const colList = [];
const root = { c: Object.create(null), id: -1, name: null };

function makeChild(node, k) {
  if (k.indexOf('.') < 0) {
    const ch = {
      c: Object.create(null),
      id: -1,
      name: node.name === null ? k : node.name + '.' + k,
    };
    node.c[k] = ch;
    return ch;
  }
  const segs = k.split('.');
  let cur = node;
  for (let i = 0; i < segs.length; i++) {
    let ch = cur.c[segs[i]];
    if (ch === undefined) {
      ch = {
        c: Object.create(null),
        id: -1,
        name: cur.name === null ? segs[i] : cur.name + '.' + segs[i],
      };
      cur.c[segs[i]] = ch;
    }
    cur = ch;
  }
  node.c[k] = cur; // cache the dotted key itself for the next row
  return cur;
}

const rowNames = new Array(rows.length);
const rowVals = new Array(rows.length);

function walk(obj, node, names, vals) {
  for (const k in obj) {
    const v = obj[k];
    let ch = node.c[k];
    if (ch === undefined) ch = makeChild(node, k);
    if (v !== null && typeof v === 'object') {
      if (Array.isArray(v)) {
        let id = ch.id;
        if (id < 0) { id = colList.length; ch.id = id; colList.push(ch.name); }
        names.push(id);
        vals.push(esc(JSON.stringify(v)));
      } else {
        walk(v, ch, names, vals);
      }
    } else {
      let id = ch.id;
      if (id < 0) { id = colList.length; ch.id = id; colList.push(ch.name); }
      names.push(id);
      if (v === null) vals.push('');
      else if (typeof v === 'string') vals.push(esc(v));
      else if (typeof v === 'number') vals.push(String(v));
      else vals.push(v ? 'true' : 'false');
    }
  }
}

for (let r = 0; r < rows.length; r++) {
  const names = [];
  const vals = [];
  walk(rows[r], root, names, vals);
  rowNames[r] = names;
  rowVals[r] = vals;
}

// Sort column names with JavaScript's default string order (UTF-16 code
// units), then map each discovery-order id to its sorted position.
const seen = Object.create(null);
for (let i = 0; i < colList.length; i++) seen[colList[i]] = i;
colList.sort();
const n = colList.length;
const perm = new Array(n);
const header = new Array(n);
for (let i = 0; i < n; i++) {
  perm[seen[colList[i]]] = i;
  header[i] = esc(colList[i]);
}

const parts = new Array(rows.length + 1);
parts[0] = header.join(',') + '\n';

// Sparse tables (average row fills under half the columns) are written
// by sorting each row's few cells into column order and emitting runs
// of commas for the gaps; dense tables fill a cells array and join it.
let tot = 0;
for (let r = 0; r < rows.length; r++) tot += rowNames[r].length;
const sparse = rows.length > 0 && tot * 2 < n * rows.length;

for (let r = 0; r < rows.length; r++) {
  const names = rowNames[r];
  const vals = rowVals[r];
  if (!sparse) {
    const cells = new Array(n).fill('');
    for (let i = 0; i < names.length; i++) cells[perm[names[i]]] = vals[i];
    parts[r + 1] = cells.join(',') + '\n';
  } else {
    const idx = new Array(names.length);
    for (let i = 0; i < names.length; i++) idx[i] = i;
    idx.sort((a, b) => perm[names[a]] - perm[names[b]]);
    let line = '';
    let prev = -1;
    for (let j = 0; j < idx.length; j++) {
      const i = idx[j];
      const p = perm[names[i]];
      line += ','.repeat(p - prev - 1) + (prev < 0 ? '' : ',') + vals[i];
      prev = p;
    }
    line += ','.repeat(prev < 0 ? n - 1 : n - 1 - prev);
    parts[r + 1] = line + '\n';
  }
}

writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', parts.join(''));
