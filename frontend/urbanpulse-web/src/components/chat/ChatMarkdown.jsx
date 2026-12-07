// Small, safe Markdown renderer for assistant replies (builds React nodes,
// never HTML strings). Supports paragraphs, **bold**, *italic*, `code`,
// [links](url), "- " bullets, "1. " numbered steps and #/##/### headings.

function renderInline(text, keyPrefix) {
  const nodes = []
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|_[^_\s][^_]*_|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g
  let last = 0
  let match
  let i = 0
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index))
    const token = match[0]
    const key = `${keyPrefix}-${i++}`
    if (token.startsWith('**') || token.startsWith('__')) {
      nodes.push(<strong key={key} className="font-semibold">{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('`')) {
      nodes.push(<code key={key} className="px-1.5 py-0.5 rounded-[6px] bg-black/[0.06] text-[0.92em] font-mono">{token.slice(1, -1)}</code>)
    } else if (token.startsWith('[')) {
      const [, label, href] = token.match(/\[([^\]]+)\]\(([^)\s]+)\)/) || []
      const safe = /^(https?:|\/)/.test(href || '') ? href : '#'
      nodes.push(
        <a key={key} href={safe} target={safe.startsWith('/') ? undefined : '_blank'} rel="noreferrer" className="text-[#0066cc] underline underline-offset-2">
          {label}
        </a>
      )
    } else {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>)
    }
    last = match.index + token.length
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

export default function ChatMarkdown({ text, tone = 'light' }) {
  if (!text) return null
  const lines = String(text).replace(/\r\n/g, '\n').split('\n')
  const blocks = []
  let list = null

  const flush = () => { if (list) { blocks.push(list); list = null } }

  lines.forEach((raw) => {
    const line = raw.trimEnd()
    const bullet = line.match(/^\s*[-*•▸]\s+(.*)$/)
    const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)$/)
    const heading = line.match(/^\s*#{1,3}\s+(.*)$/)

    if (bullet) {
      if (!list || list.type !== 'ul') { flush(); list = { type: 'ul', items: [] } }
      list.items.push(bullet[1])
    } else if (numbered) {
      if (!list || list.type !== 'ol') { flush(); list = { type: 'ol', items: [], start: Number(numbered[1]) } }
      list.items.push(numbered[2])
    } else if (heading) {
      flush()
      blocks.push({ type: 'h', text: heading[1] })
    } else if (!line.trim()) {
      flush()
    } else {
      flush()
      blocks.push({ type: 'p', text: line })
    }
  })
  flush()

  const muted = tone === 'dark' ? 'text-white/60' : 'text-[#86868b]'
  const badge = tone === 'dark' ? 'bg-white/20 text-white' : 'bg-[#0071e3]/10 text-[#0066cc]'

  return (
    <div className="space-y-2.5">
      {blocks.map((b, bi) => {
        if (b.type === 'h') return <p key={bi} className="font-semibold">{renderInline(b.text, `h${bi}`)}</p>
        if (b.type === 'p') return <p key={bi}>{renderInline(b.text, `p${bi}`)}</p>
        if (b.type === 'ul') {
          return (
            <ul key={bi} className="space-y-1.5">
              {b.items.map((item, ii) => (
                <li key={ii} className="flex gap-2.5">
                  <span className={`mt-[0.6em] w-1.5 h-1.5 rounded-[9999px] flex-shrink-0 bg-current ${muted}`} aria-hidden />
                  <span className="min-w-0">{renderInline(item, `u${bi}-${ii}`)}</span>
                </li>
              ))}
            </ul>
          )
        }
        return (
          <ol key={bi} className="space-y-2">
            {b.items.map((item, ii) => (
              <li key={ii} className="flex gap-2.5">
                <span className={`mt-[0.1em] w-5 h-5 rounded-[9999px] flex-shrink-0 flex items-center justify-center text-[11px] font-semibold ${badge}`}>
                  {b.start + ii}
                </span>
                <span className="min-w-0">{renderInline(item, `o${bi}-${ii}`)}</span>
              </li>
            ))}
          </ol>
        )
      })}
    </div>
  )
}
