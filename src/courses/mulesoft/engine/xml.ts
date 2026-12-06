// Small XML parser for Mule configuration files: elements, attributes, text, CDATA, comments. Tracks line numbers so problems can point at them.
export interface XNode { name: string; attrs: Record<string, string>; children: XNode[]; text: string; line: number; path?: string }
export class XmlError extends Error { constructor(message: string, public line: number) { super(message) } }

const ENT: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&apos;': "'" }
const decode = (s: string) => s.replace(/&(lt|gt|amp|quot|apos);/g, (m) => ENT[m])

export function parseXml(src: string): XNode {
  let i = 0, line = 1
  const n = src.length
  const root: XNode = { name: '#root', attrs: {}, children: [], text: '', line: 1 }
  const stack: XNode[] = [root]
  const adv = (to: number) => { for (; i < to; i++) if (src[i] === '\n') line++ }
  while (i < n) {
    const top = stack[stack.length - 1]
    if (src.startsWith('<!--', i)) { const e = src.indexOf('-->', i); if (e < 0) throw new XmlError('Unterminated comment', line); adv(e + 3); continue }
    if (src.startsWith('<![CDATA[', i)) { const e = src.indexOf(']]>', i); if (e < 0) throw new XmlError('Unterminated CDATA section', line); top.text += src.slice(i + 9, e); adv(e + 3); continue }
    if (src.startsWith('<?', i)) { const e = src.indexOf('?>', i); if (e < 0) throw new XmlError('Unterminated declaration', line); adv(e + 2); continue }
    if (src.startsWith('<!', i)) { const e = src.indexOf('>', i); adv(e < 0 ? n : e + 1); continue }
    if (src.startsWith('</', i)) {
      const e = src.indexOf('>', i); if (e < 0) throw new XmlError('Unterminated closing tag', line)
      const name = src.slice(i + 2, e).trim()
      if (stack.length < 2 || top.name !== name) throw new XmlError(`Expected </${stack.length > 1 ? top.name : '...'}> but found </${name}>`, line)
      stack.pop(); adv(e + 1); continue
    }
    if (src[i] === '<') {
      const startLine = line
      let j = i + 1
      while (j < n && !/[\s/>]/.test(src[j])) j++
      const name = src.slice(i + 1, j)
      if (!name) throw new XmlError("A '<' must be followed by an element name. Write &lt; for a literal less-than sign.", line)
      const attrs: Record<string, string> = {}
      for (;;) {
        while (j < n && /\s/.test(src[j])) { if (src[j] === '\n') line++; j++ }
        if (j >= n) throw new XmlError(`The element <${name}> is not closed with >`, startLine)
        if (src[j] === '>' || (src[j] === '/' && src[j + 1] === '>')) break
        let k = j
        while (k < n && !/[\s=/>]/.test(src[k])) k++
        const an = src.slice(j, k)
        if (!an) throw new XmlError(`Unexpected character '${src[j]}' in <${name}>`, line)
        while (k < n && /\s/.test(src[k])) k++
        if (src[k] !== '=') throw new XmlError(`The attribute '${an}' in <${name}> needs a value, for example ${an}="..."`, line)
        k++
        while (k < n && /\s/.test(src[k])) k++
        const q = src[k]
        if (q !== '"' && q !== "'") throw new XmlError(`The value of '${an}' in <${name}> must be in quotes`, line)
        const e = src.indexOf(q, k + 1)
        if (e < 0) throw new XmlError(`The value of '${an}' in <${name}> is not closed`, line)
        attrs[an] = decode(src.slice(k + 1, e))
        for (let z = k; z < e; z++) if (src[z] === '\n') line++
        j = e + 1
      }
      const node: XNode = { name, attrs, children: [], text: '', line: startLine }
      top.children.push(node)
      if (src[j] === '/') { i = j + 2 } else { stack.push(node); i = j + 1 }
      continue
    }
    const e = src.indexOf('<', i)
    const end = e < 0 ? n : e
    top.text += decode(src.slice(i, end))
    adv(end)
  }
  if (stack.length > 1) throw new XmlError(`The element <${stack[stack.length - 1].name}> is never closed`, stack[stack.length - 1].line)
  const el = root.children
  if (el.length !== 1) throw new XmlError(el.length ? 'An XML file can have only one root element' : 'The file has no XML element', 1)
  return el[0]
}
