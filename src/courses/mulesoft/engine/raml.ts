// APIkit-lite: a reader for the small part of RAML 1.0 the simulated APIkit router understands.
// Pure TypeScript. Anything outside the subset is reported as a problem (never silently ignored), so a learner never believes the
// router checks something it does not. Supported: title, version, baseUri, mediaType, description; static resources (nested paths);
// get/post/put/patch/delete/head/options; queryParameters (with an explicit `required`); body media types; responses (ignored).

export interface RamlQuery { name: string; required: boolean; line: number }
export interface RamlMethod { name: string; query: RamlQuery[]; bodyTypes: string[]; line: number }
export interface RamlResource { path: string; methods: Map<string, RamlMethod>; line: number }
export interface RamlProblem { line: number; message: string }
export interface RamlApi { title: string; version: string; resources: Map<string, RamlResource>; problems: RamlProblem[] }

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options']
const ROOT_KEYS = ['title', 'version', 'baseUri', 'mediaType', 'description']
const NOT_SUPPORTED = 'APIkit-lite does not read it. Supported: title, version, baseUri, mediaType, description, static resources, methods, queryParameters, body media types and responses.'

type Kind = 'root' | 'resource' | 'method' | 'query' | 'param' | 'body' | 'bodyType' | 'ignore'
interface Frame { indent: number; kind: Kind; res?: RamlResource; method?: RamlMethod; param?: RamlQuery; path?: string }

export function parseRaml(text: string): RamlApi {
  const api: RamlApi = { title: '', version: '', resources: new Map(), problems: [] }
  const problem = (line: number, message: string) => api.problems.push({ line, message })
  const lines = text.replace(/\r/g, '').split('\n')
  const first = lines.findIndex((l) => l.trim() !== '')
  if (first < 0 || lines[first].trim() !== '#%RAML 1.0') problem(first < 0 ? 1 : first + 1, 'The first line of the file must be #%RAML 1.0 (APIkit-lite reads RAML 1.0 only)')
  const stack: Frame[] = [{ indent: -1, kind: 'root' }]
  const pending = new Map<string, RamlResource>()
  lines.forEach((raw, idx) => {
    const line = idx + 1
    if (!raw.trim() || raw.trim().startsWith('#')) return
    if (/^\s*\t/.test(raw)) { problem(line, 'Tabs are not allowed in RAML indentation; use spaces'); return }
    const indent = raw.length - raw.trimStart().length
    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop()
    const top = stack[stack.length - 1]
    if (top.kind === 'ignore') return // responses, examples and other text that is not read (may hold JSON lines)
    const m = /^\s*([^:\s][^:]*?)\s*:\s*(.*?)\s*$/.exec(raw)
    if (!m) { problem(line, `Cannot read this line as "key: value": ${raw.trim()}`); return }
    const key = m[1], value = m[2].replace(/^["'](.*)["']$/, '$1')
    const push = (f: Omit<Frame, 'indent'>) => stack.push({ ...f, indent })
    const unsupported = (what: string) => { problem(line, `'${key}' ${what} is not supported. ${NOT_SUPPORTED}`); push({ kind: 'ignore' }) }
    switch (top.kind) {
      case 'root':
        if (key === 'title') api.title = value
        else if (key === 'version') api.version = value
        else if (ROOT_KEYS.includes(key)) { /* read, not used */ }
        else if (key.startsWith('/')) { const r = openResource(key, key, line); push({ kind: 'resource', res: r, path: key }) }
        else unsupported('at the top of the file')
        return
      case 'resource':
        if (key.startsWith('/')) { const full = (top.path ?? '') + key; const r = openResource(full, key, line); push({ kind: 'resource', res: r, path: full }) }
        else if (METHODS.includes(key)) { const mm: RamlMethod = { name: key, query: [], bodyTypes: [], line }; top.res!.methods.set(key, mm); push({ kind: 'method', method: mm, res: top.res }) }
        else if (key === 'description' || key === 'displayName') { /* documentation only */ }
        else unsupported(`in resource ${top.path}`)
        return
      case 'method':
        if (key === 'queryParameters') push({ kind: 'query', method: top.method })
        else if (key === 'body') push({ kind: 'body', method: top.method })
        else if (key === 'responses') push({ kind: 'ignore' })
        else if (key === 'description' || key === 'displayName') { /* documentation only */ }
        else unsupported(`in ${top.method!.name} ${top.res!.path}`)
        return
      case 'query': {
        const optional = key.endsWith('?'), name = optional ? key.slice(0, -1) : key
        const q: RamlQuery = { name, required: optional ? false : undefined as unknown as boolean, line }
        top.method!.query.push(q)
        push({ kind: 'param', param: q })
        return
      }
      case 'param':
        if (key === 'required') {
          if (value === 'true') top.param!.required = true
          else if (value === 'false') top.param!.required = false
          else problem(line, `'required' must be true or false, not '${value}'`)
        } else if (key === 'type') { if (value !== 'string') problem(line, `The query parameter type '${value}' is not checked: APIkit-lite only tells whether a parameter is present, not whether its value matches a type. Use type: string or leave it out.`) }
        else if (key === 'description' || key === 'example' || key === 'displayName') { /* documentation only */ }
        else unsupported(`on query parameter ${top.param!.name}`)
        return
      case 'body':
        if (key.includes('/')) { top.method!.bodyTypes.push(key.toLowerCase()); push({ kind: 'bodyType' }) }
        else unsupported('(a body is declared per media type, for example application/json:)')
        return
      case 'bodyType':
        if (key === 'example' || key === 'description' || key === 'displayName') push({ kind: 'ignore' })
        else { problem(line, `'${key}' in a body is not supported: APIkit-lite does not validate a request body against a type. ${NOT_SUPPORTED}`); push({ kind: 'ignore' }) }
        return
    }
  })
  // a query parameter must say whether it is required (the default is not read from the docs, so it is never guessed)
  for (const r of api.resources.values()) for (const mm of r.methods.values()) for (const q of mm.query) {
    if ((q.required as unknown) === undefined) { problem(q.line, `The query parameter '${q.name}' must say 'required: true' or 'required: false' (APIkit-lite does not guess the default)`); q.required = false }
  }
  return api

  function openResource(full: string, key: string, line: number): RamlResource {
    if (/[{}]/.test(key)) problem(line, `The resource '${full}' has a URI parameter. APIkit-lite supports static paths only (use a query parameter instead).`)
    let r = pending.get(full)
    if (!r) { r = { path: full, methods: new Map(), line }; pending.set(full, r); api.resources.set(full, r) }
    return r
  }
}

/** Resources with at least one method, which is what the router can match. */
export function routable(api: RamlApi): RamlResource[] { return [...api.resources.values()].filter((r) => r.methods.size > 0) }
