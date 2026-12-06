// Headless check of the in-browser DataWeave interpreter (src/lib/dataweave.ts) and of every MuleSoft exercise:
// each solution must print what the exercise expects, and the starter must NOT already solve it.
// Run: npm run verify:dw
import { build } from 'esbuild'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'

const out = '/tmp/dataweave.bundle.mjs'
await build({ entryPoints: ['src/lib/dataweave.ts'], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error' })
const { runDataWeave, DwError } = await import(pathToFileURL(out).href)
const solvedMod = '/tmp/solved.bundle.mjs'
await build({ entryPoints: ['src/lib/solved.ts'], bundle: true, format: 'esm', outfile: solvedMod, platform: 'node', logLevel: 'error' })
const { matchesExpected } = await import(pathToFileURL(solvedMod).href)

let checks = 0, bad = 0
const fail = (m) => { bad++; console.log('FAIL:', m) }
const run = (src) => { try { return { ok: true, out: runDataWeave(src).output } } catch (e) { if (e instanceof DwError) return { ok: false, err: e.message, line: e.line }; throw e } }
const H = '%dw 2.0\noutput application/json\n'

// [name, script, expected output] or [name, script, { error: substring, line? }]
const cases = [
  ['course 6.3 example', H + `var input = { "customer": { "id": "C-1001", "name": "Ada", "vip": true }, "orders": [ { "id": "O-1", "total": 199.99 }, { "id": "O-2", "total": 55.50 } ] }\n---\n{ customerId: input.customer.id, displayName: upper(input.customer.name), isVip: input.customer.vip, orderCount: sizeOf(input.orders), grandTotal: sum(input.orders map $.total) }`,
   '{\n  "customerId": "C-1001",\n  "displayName": "ADA",\n  "isVip": true,\n  "orderCount": 2,\n  "grandTotal": 255.49\n}\n'],
  ['map with $', H + '---\n[1, 2, 3] map $ * 2', '[\n  2,\n  4,\n  6\n]\n'],
  ['map with lambda and index', H + '---\n["a", "b"] map (item, i) -> { i: i, v: item }', '[\n  {\n    "i": 0,\n    "v": "a"\n  },\n  {\n    "i": 1,\n    "v": "b"\n  }\n]\n'],
  ['filter then map chain', H + 'var items = [{ sku: "A", qty: 1 }, { sku: "B", qty: 3 }, { sku: "C", qty: 5 }]\n---\nitems filter ($.qty > 1) map $.sku', '[\n  "B",\n  "C"\n]\n'],
  ['reduce with default accumulator', H + '---\n[1, 2, 3, 4] reduce ((item, acc = 0) -> acc + item)', '10\n'],
  ['reduce shorthand uses first element', H + '---\n[1, 2, 3] reduce ($ + $$)', '6\n'],
  ['groupBy', H + '---\n[{ t: "a", v: 1 }, { t: "b", v: 2 }, { t: "a", v: 3 }] groupBy $.t', '{\n  "a": [\n    {\n      "t": "a",\n      "v": 1\n    },\n    {\n      "t": "a",\n      "v": 3\n    }\n  ],\n  "b": [\n    {\n      "t": "b",\n      "v": 2\n    }\n  ]\n}\n'],
  ['mapObject with dynamic key', H + '---\n{ a: 1, b: 2 } mapObject ((value, key) -> { (upper(key)): value * 10 })', '{\n  "A": 10,\n  "B": 20\n}\n'],
  ['pluck keys', H + '---\n{ a: 1, b: 2 } pluck $$', '[\n  "a",\n  "b"\n]\n'],
  ['default on null', H + '---\n{ a: 1 }.b default "none"', '"none"\n'],
  ['default does not hide a coercion error', H + '---\n"abc" as Number default 0', { error: 'Cannot coerce String ("abc") to Number' }],
  ['match with guard', H + 'var x = 5\n---\nx match { case 1 -> "one" case n if n > 3 -> "big" else -> "other" }', '"big"\n'],
  ['match on type', H + '---\n[1, "a", true] map ($ match { case is Number -> "n" case is String -> "s" else -> "o" })', '[\n  "n",\n  "s",\n  "o"\n]\n'],
  ['multi-value selector', H + 'var d = { a: 1, a: 2, b: 3 }\n---\nd.*a', '[\n  1,\n  2\n]\n'],
  ['descendants selector', H + 'var d = { x: { price: 1, y: { price: 2 } }, price: 3 }\n---\nd..price', '[\n  1,\n  2,\n  3\n]\n'],
  ['filter selector', H + 'var d = { items: [{ q: 1 }, { q: 4 }] }\n---\nd.items[?($.q > 2)]', '[\n  {\n    "q": 4\n  }\n]\n'],
  ['index selectors', H + '---\n{ first: [10, 20, 30][0], last: [10, 20, 30][-1], missing: [1][5] }', '{\n  "first": 10,\n  "last": 30,\n  "missing": null\n}\n'],
  ['selector on null is null', H + '---\n{ a: null }.a.b.c', 'null\n'],
  ['exists operator', H + '---\n{ a: { b: 1 }.b?, c: { b: 1 }.z? }', '{\n  "a": true,\n  "c": false\n}\n'],
  ['string concat', H + '---\n"a" ++ "b" ++ 1', '"ab1"\n'],
  ['array and object concat', H + '---\n{ l: [1] ++ [2], o: { a: 1 } ++ { b: 2 } }', '{\n  "l": [\n    1,\n    2\n  ],\n  "o": {\n    "a": 1,\n    "b": 2\n  }\n}\n'],
  ['object minus keys', H + '---\n{ a: 1, b: 2 } -- ["a"]', '{\n  "b": 2\n}\n'],
  ['function and do', H + 'fun double(n) = n * 2\n---\n{ a: double(21), b: do { var k = 2 --- k * 3 } }', '{\n  "a": 42,\n  "b": 6\n}\n'],
  ['recursion', H + 'fun fact(n) = if (n <= 1) 1 else n * fact(n - 1)\n---\nfact(5)', '120\n'],
  ['decimal arithmetic is exact', H + '---\n[0.1 + 0.2, 199.99 + 55.5, 10 / 4]', '[\n  0.3,\n  255.49,\n  2.5\n]\n'],
  ['comments are ignored', H + '// a comment\n---\n/* block */ 1 + 1 // trailing', '2\n'],
  ['if else', H + '---\nif (1 > 2) "a" else "b"', '"b"\n'],
  ['as String with format', H + '---\n1234.5 as String { format: "#,##0.00" }', '"1,234.50"\n'],
  ['orderBy / distinctBy / flatten', H + '---\n{ o: [3, 1, 2] orderBy $, d: [1, 1, 2] distinctBy $, f: flatten([[1], [2, 3]]) }', '{\n  "o": [\n    1,\n    2,\n    3\n  ],\n  "d": [\n    1,\n    2\n  ],\n  "f": [\n    1,\n    2,\n    3\n  ]\n}\n'],
  ['string functions', H + '---\n{ s: "a,b,c" splitBy ",", j: ["x", "y"] joinBy "-", c: contains("hello", "ell"), t: trim("  hi  ") }', '{\n  "s": [\n    "a",\n    "b",\n    "c"\n  ],\n  "j": "x-y",\n  "c": true,\n  "t": "hi"\n}\n'],
  ['to range', H + '---\n(1 to 3) map $ * $', '[\n  1,\n  4,\n  9\n]\n'],
  ['call with $ inside a non-HOF call', H + '---\n[{ n: "ada" }] map upper($.n)', '[\n  "ADA"\n]\n'],
  ['empty containers', H + '---\n{ a: [], b: {} }', '{\n  "a": [],\n  "b": {}\n}\n'],
  ['CSV output', '%dw 2.0\noutput application/csv\n---\n[{ id: 1, name: "Ada, A" }, { id: 2, name: "Bo" }]', 'id,name\n1,"Ada, A"\n2,Bo\n'],
  ['CSV without header', '%dw 2.0\noutput application/csv header=false\n---\n[{ id: 1, name: "A" }]', '1,A\n'],
  ['XML output with attribute', '%dw 2.0\noutput application/xml\n---\n{ orders: { (["a", "b"] map { order @(id: $): { total: 1 } }) } }',
   "<?xml version='1.0' encoding='UTF-8'?>\n<orders>\n  <order id=\"a\">\n    <total>1</total>\n  </order>\n  <order id=\"b\">\n    <total>1</total>\n  </order>\n</orders>\n"],
  ['default parameter value', H + 'fun tax(a, rate = 0.18) = a + a * rate\n---\n[tax(100), tax(100, 0.5)]', '[\n  118,\n  150\n]\n'],
  ['range selector', H + '---\n{ a: [10, 20, 30, 40][1 to 2], b: "hello"[0 to 1], c: [1, 2][0 to 0] }', '{\n  "a": [\n    20,\n    30\n  ],\n  "b": "he",\n  "c": [\n    1\n  ]\n}\n'],
  ['orderBy with negative key (descending)', H + '---\n[1, 3, 2] orderBy -$', '[\n  3,\n  2,\n  1\n]\n'],
  ['missing argument is null and errors clearly', H + 'fun tax(a, rate) = a * rate\n---\ntax(100)', { error: "'*'" }],
  ['bindings are visible to the script', '__BIND__'],
  ['read csv', H + '---\nread("id,name\\n1,Ada\\n2,\\"Bo, B\\"\\n", "application/csv")', '[\n  {\n    "id": "1",\n    "name": "Ada"\n  },\n  {\n    "id": "2",\n    "name": "Bo, B"\n  }\n]\n'],
  ['read json then write csv', H + '---\nwrite(read("[{\\"a\\":1}]", "application/json"), "application/csv")', '"a\\n1\\n"\n'],
  ['uuid has the right shape', H + '---\nsizeOf(uuid())', '36\n'],
  ['string interpolation', H + 'var o = { id: 7, items: [1, 2] }\n---\n[ "Order $(o.id) has $(sizeOf(o.items)) items", \'x $(o.id + 1)\', "cost \\$5", "plain $ sign" ]', '[\n  "Order 7 has 2 items",\n  "x 8",\n  "cost $5",\n  "plain $ sign"\n]\n'],
  ['interpolation inside a lambda', H + '---\n["a", "b"] map "item $($)"', '[\n  "item a",\n  "item b"\n]\n'],
  // errors the course teaches, with correct line numbers
  ['error: + on strings', H + '---\n"a" + "b"', { error: "To join text use '++'", line: 4 }],
  ['error: unknown reference with line', H + '---\n{\n  a: nope\n}', { error: 'Unable to resolve reference of: nope', line: 5 }],
  ['error: payload explained', H + '---\npayload.x', { error: 'define your input in the header' }],
  ['error: missing separator', '%dw 2.0\noutput application/json\n1', { error: 'Missing the --- line' }],
  ['error: compare with null', H + '---\n{ a: 1 }.b > 1', { error: 'Cannot compare Null' }],
  ['error: non-boolean condition', H + '---\nif ("yes") 1 else 2', { error: 'must be a Boolean' }],
  ['error: unsupported output', '%dw 2.0\noutput application/yaml\n---\n1', { error: 'not supported in this IDE' }],
  ['error: runaway recursion is stopped', H + 'fun f(n) = f(n + 1)\n---\nf(1)', { error: 'Stack overflow' }],
  ['error: XML array under a key', '%dw 2.0\noutput application/xml\n---\n{ a: { b: [1, 2] } }', { error: 'spread them' }],
  ['error: incomplete expression', H + '---\n1 +', { error: 'incomplete' }],
]
for (const [name, src0, want] of cases) {
  checks++
  if (src0 === '__BIND__') {
    const b = runDataWeave(H + '---\n{ a: payload.x, b: vars.n + 1, c: p("k"), d: attributes.queryParams.q default "z" }', { payload: { x: 1 }, vars: { n: 41 }, attributes: { queryParams: {} }, p: (k) => 'v-' + k }).output
    if (b !== '{\n  "a": 1,\n  "b": 42,\n  "c": "v-k",\n  "d": "z"\n}\n') fail('bindings: ' + JSON.stringify(b))
    continue
  }
  const src = src0
  const r = run(src)
  if (typeof want === 'string') { if (!r.ok) fail(`${name}: threw "${r.err}"`); else if (r.out !== want) fail(`${name}:\n  got  ${JSON.stringify(r.out)}\n  want ${JSON.stringify(want)}`) }
  else {
    if (r.ok) fail(`${name}: expected an error containing "${want.error}" but got output ${JSON.stringify(r.out)}`)
    else if (!r.err.includes(want.error)) fail(`${name}: error was "${r.err}", wanted "${want.error}"`)
    else if (want.line && r.line !== want.line) fail(`${name}: error line ${r.line}, wanted ${want.line}`)
  }
}

// ---- exercises
const dir = 'content/exercises/mulesoft'
let ex = 0
if (fs.existsSync(dir)) {
  const { loadExercises } = await import(pathToFileURL(process.cwd() + '/scripts/exercises.mjs').href)
  for (const e of loadExercises(dir)) {
    ex++
    const sol = run(e.solution), st = run(e.starter)
    checks += 2
    if (!sol.ok) { fail(`exercise ${e.id}: the solution fails: ${sol.err}`); continue }
    if (!matchesExpected(e, sol.out)) fail(`exercise ${e.id}: the solution output does not satisfy @@ expect\n${sol.out}`)
    if (st.ok && matchesExpected(e, st.out)) fail(`exercise ${e.id}: the STARTER already solves the exercise`)
  }
}
console.log(`${bad ? 'FAILED' : 'All'} ${checks} checks ${bad ? `(${bad} failed)` : 'passed ✓'} (${cases.length} interpreter cases, ${ex} exercises)`)
process.exit(bad ? 1 : 0)
