# Fastest Nested JSON Flattener to Dotted CSV

![make.fun competition](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce.svg) ![rank](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/jinan86/json-flattener-dotted-csv-dec15/rank.svg) ![reward](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/jinan86/json-flattener-dotted-csv-dec15/reward.svg)

Entry for the make.fun bounty [Fastest Nested JSON Flattener to Dotted CSV](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce): flatten a JSON array of objects into one CSV table whose columns are the dotted paths of every leaf field, sorted in JavaScript's default string order, with LF line ends and quoting only where a field holds a comma, quote, LF or CR.

## Approach

`main.ts` is plain JavaScript (Node 22 runs it as-is) using only the standard library. It reads the single `<id>.in` file from `MAKEFUN_INPUT_DIR` (default `/input`), parses it with `JSON.parse`, and writes `<id>.out` to `MAKEFUN_OUTPUT_DIR` (default `/output`).

The speed-critical idea is a **column trie**: each trie node is one dotted column name, reached by walking key segments. A key that itself holds dots is split into segments, so `{"a.b": 1}` and `{"a": {"b": 2}}` land on the same node and share a column. Children maps have no prototype, so `__proto__`, `constructor` and friends are ordinary keys. Walking the trie avoids rebuilding and re-hashing the full dotted name for every leaf of every row — the full name is built once, when a node is created, and each node caches its column id after its first leaf. An empty object therefore names no column, while a `null` leaf still names one (with an empty cell).

Cells are formatted during the walk: strings as-is, numbers via `String(v)` (the same text `JSON.stringify` writes), booleans as `true`/`false`, arrays as compact `JSON.stringify(array)`, `null` as empty. A field is quoted exactly when a single regex finds a comma, quote, LF or CR in it, with inner quotes doubled.

After the walk, column names are sorted with `names.sort()` (default UTF-16 code-unit order) and each discovery-order id is mapped to its sorted position. Output adapts to density: sparse tables (average row fills under half the columns) sort each row's few cells into column order and emit runs of commas for the gaps, while dense tables fill a cells array and `join(',')` it. The whole output is joined once and written in a single `writeFileSync`.

## Testing

- All 5 public examples (brief example, edges, empty array, no-columns, practice) match the reference outputs byte for byte (`cmp`), and `grade-local --driver process` passes 5/5 with 100/100 points.
- A fuzz run of 311 generated cases against an independent Python reference implementation covers `__proto__`/`constructor` keys, dotted keys vs nested paths (including `.a`, `a.`, `.`, `a..b`), nested arrays, `null`, empty objects, comma/quote/CR/LF/tab fields, emoji and U+E000 keys, exponent numbers, empty rows and `[]` — all byte-identical.
- Benchmark variants (per-row maps vs column ids vs trie, fill/join vs sparse comma-runs, regex vs indexOf vs char-scan quoting) were timed in-process over the practice example plus synthetic dense-log, wide-sparse, text-heavy, array-heavy, deep-nesting and numeric datasets; the trie + adaptive-sparse design above was the fastest and simplest of the leaders. On this machine a cold run over the practice example (0.8 MB in, 1.46 MB out) takes about 220–285 ms wall including Node startup.

## Run

```sh
MAKEFUN_INPUT_DIR=/input MAKEFUN_OUTPUT_DIR=/output node main.ts
```

With the environment variables unset it reads `/input` and writes `/output`, as the grader mounts them.
