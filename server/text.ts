// @ts-nocheck
// Small text helpers, and the masking every string from a session goes through before it is shown.
import path from 'node:path'
import { handsOver } from './asks.ts'

export const clip = (s, n = 140) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s }
export const base = p => path.basename(String(p ?? '')) || 'a file'

// A secret's value: in escaped quotes (JSON in a string), in quotes with any spaces, or bare
// A quote never closed takes the rest of its line; one followed by a space or punctuation is closing other text
const VALUE = String.raw`(\\"(?:(?!\\")[^\n])*\\"|"(?:\\.|[^"\\\n])*"|'[^'\n]*'|\`+[^\`\n]+\`+|(?:\\"|["'])(?![\s)\]}.,:;|+&>])[^\n]+|[^\s"',;\\}]+)`
// Between a name and its value: Markdown marks, line breaks, a list mark or the start of a code block; a table or a heading is no value
const SEP = String.raw`(?:\\*["'])?(?:[*_\`~]{1,4}|</\w{1,10}>){0,2}\s*[:=](?:(?:[*_\`~]{1,4}|</\w{1,10}>)(?=\s))?\s*(?:>\s*)*(?:(?:[-*•]|\d{1,3}[.)])[ \t]+)?(?:(?:\`{3,}|~{3,})[^\n]*\n\s*)?(?!(?<=\n[ \t]{0,20})(?:\||#{1,6}[ \t]))`
const NAMES = String.raw`(?:pass(?:word|wd|phrase)?|pwd|token|secret|api[ _-]?key|(?:secret[ _-]?)?access[ _-]?key(?:[ _-]?id)?|private[ _-]?key|secret[ _-]?key)`
const hide = value => value[0] === '`' ? '`•••`' : value.startsWith('\\"') ? '\\"•••\\"' : /^["']/.test(value) ? `${value[0]}•••${value[0]}` : '•••'
const named = (name, flags) => [new RegExp(`(${name})${VALUE}`, flags), (_, head, value) => head + hide(value)]
const SECRETS = [
  [/-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----|$)/g, '•••'],
  [/(authorization(?:\\*["'])?[*_`]{0,4}\s*[:=][*_`]{0,4}\s*(?:\\*["'])?(?:(?:basic|bearer|token|apikey)\s+)?)(?!(?:basic|bearer|token|apikey)\s)[^\s"'\\,;]+/gi, '$1•••'],
  // A YAML block: every line set in under its name
  [new RegExp(String.raw`(${NAMES}["']?[ \t]*:[ \t]*[|>][+-]?[ \t]*\n)(?:\n*[ \t]+[^\n]+)+`, 'gi'), '$1  •••'],
  // A heading or a bold line that is only a name, with one word or code under it
  [new RegExp(String.raw`(^[ \t>]*(?:#{1,6}[ \t]+|\*\*|__)[*_\`]{0,3}(?:[\w-]{1,30} ){0,3}${NAMES}[*_\`]{0,4}[ \t]*\n\s*(?:(?:\`{3,}|~{3,})[^\n]*\n\s*|(?:[-*•>]|\d{1,3}[.)])[ \t]+)?)(?=[^\n]*\w)(?!#|\|)\S+[ \t]*$`, 'gim'), '$1•••'],
  // Also several, or with a short remark: Passwords, Password (prod)
  named(NAMES + String.raw`(?:(?<!token)s)?(?:[ \t]\([^()\n]{0,40}\))?` + SEP, 'gi'),
  named(String.raw`\b[A-Z][A-Z0-9_]*_(?:KEY|TOKEN|SECRET|PASSWORD|PWD)S?` + SEP, 'g'),
  named(String.raw`--(?:[\w-]{0,40}-)?(?:password|token|secret|api[_-]?key|access[_-]?key|secret[_-]?key|private[_-]?key)(?:=|[ \t]+)(?!-)`, 'gi'),
  [/(\bcurl\b[^\n]*?\s(?:-u|--user)[ =]*)(?:(["'])([^"'\n:]*:)[^"'\n]*\2|([^\s"':]+:)[^\s"']+)/g, (_, head, quote, quoted, bare) => head + (quote ? `${quote}${quoted}•••${quote}` : `${bare}•••`)],
  [/(X-Amz-(?:Signature|Security-Token|Credential)=)[^&\s"']+/gi, '$1•••'],
  named(String.raw`\bmysql\w*\b[^\n]*?\s-p(?=\S)`, 'g'),
  named(String.raw`\bidentified\s+by\s+`, 'gi'),
  [/(\bbearer\s+)[\w.~+/=-]{16,}/gi, '$1•••'],
  [/(:\/\/[^\s:@/]*:)[^\s@/]+(?=@)/g, '$1•••'],
  // The same with a slash or @ in the password, which must be short to stay fast
  [/(:\/\/[^\s:@/]+:)[^\s"'?#]{1,200}(?=@)/g, '$1•••'],
  [/(https?:\/\/)[^\s/@:"']{8,}(?=@)/g, '$1•••'],
  // A Go data source name, which has no scheme; in quotes its password may hold spaces
  [/(["'])([\w.-]{1,64}:)[^"'\n]{1,200}(?=@(?:tcp6?|udp|unix)\()/g, '$1$2•••'],
  [/(^|[\s"'=(])([\w.-]{1,64}:)[^\s"']{1,200}(?=@(?:tcp6?|udp|unix)\()/g, '$1$2•••'],
  [/(hooks\.slack\.com\/services\/)[\w/]+/g, '$1•••'],
  [/\b(gh[pousr]_|github_pat_|glpat-|npm_|xox[abposr]-|xapp-|sk-|[rs]k_live_|AIza)[A-Za-z0-9_-]{16,}/g, '$1•••'],
  [/\b(AKIA|ASIA)[A-Z0-9]{12,}/g, '$1•••'],
  [/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g, '•••'],
]

// In a table the name is in the cell before the value, or on top of its column
const KEY_CELL = new RegExp(String.raw`^(?:[\w.-]{1,40} ){0,3}(?:[\w.-]{0,40}(?:(?!pass|token)${NAMES}s?|password|passwd|passphrase|token)|(?:[\w.-]{0,40}[_.-])?pass|authorization)(?:\s*\([^)]*\)|\s*\/\s.*|\s+(?:for|of|in|on|to)\s.*)?$`, 'i')
const readLabel = cell => cell.length > 200 ? '' : cell.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]*>/g, '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/^[\s*_`~"']+|[\s*_`~"':=]+$/g, '')
// "Pass" beside "Fail" counts tests
const listKeys = cells => {
  const labels = cells.map(readLabel), isCount = labels.some(l => /^fail/i.test(l))
  return labels.flatMap((l, i) => KEY_CELL.test(l) && !(isCount && /^pass$/i.test(l)) ? [i] : [])
}
// Says something about a secret, and is none
const ORDINARY = /^[\s*_]*(?:yes|no|true|false|required|optional|string|none|n\/a|[✅❌✓✗✔✘—–-])[\s*_]*$/iu
// head is null for the row on top, whose plain words name columns when a line is ruled under it
export function maskCells(cells, head, isRuled) {
  const [first = Infinity] = listKeys(cells), shift = head ? cells.lead - head.lead || 0 : 0
  const isUnderKey = i => !!head && (head.keys.includes(i) || head.keys.includes(i - shift) || (cells.length > head.size && i > head.keys[0]))
  return cells.map((cell, i) => {
    const isSecret = head ? i > first || isUnderKey(i) : i > first && !(isRuled && /^[\p{L}\s*_]+$/u.test(cell))
    return isSecret && cell.trim() && !ORDINARY.test(cell) ? ' ••• ' : cell
  })
}
export const readHead = cells => ({ keys: listKeys(cells), size: cells.length, lead: cells.lead || 0 })
const isRule = line => !!line && line.includes('-') && /[|+]/.test(line) && /^[ \t>|:+-]+$/.test(line)
function maskTables(text) {
  if (!text.includes('|')) return text
  const lines = text.split('\n')
  let head = null, isRuled = false
  for (const [i, line] of lines.entries()) {
    if (isRule(line)) { isRuled = !!head; continue }
    if (!line.includes('|') || !(/^[ \t>+-]*\|/.test(line) || isRuled || isRule(lines[i + 1]))) { head = null; isRuled = false; continue }
    const cells = line.split(/(?<!\\)\|/)
    // An outer line makes an empty first cell, which a row of the same table may leave out
    cells.lead = /^[ \t>+-]*$/.test(cells[0]) ? 1 : 0
    lines[i] = maskCells(cells, head, isRule(lines[i + 1])).join('|')
    head ||= readHead(cells)
  }
  return lines.join('\n')
}
export const mask = text => SECRETS.reduce((s, [re, to]) => s.replace(re, to), maskTables(String(text ?? '')))

// Bounded, as a text of marks alone would take seconds
export const BOLD = /(?<![\w/*])\*\*(?=\S)([^\n]{0,1000}?\S)\*\*(?![\w/*])/g
// Markdown as plain words: the marks go, and a table row reads as a short list. Secrets go first, while the marks still say what they are
export const plainWords = text => mask(text)
  .replace(/^[ \t]*(```|~~~)[^\n]*$/gm, '')
  .replace(/^(?=[^\n]*-{2})(?=[^\n]*\|)[ \t|:-]+$/gm, '')
  .replace(/^[ \t]*\|(.*)$/gm, (_, row) => row.split('|').map(c => c.trim()).filter(Boolean).join(', '))
  .replace(/^[ \t]*(#{1,6}|>)[ \t]+/gm, '')
  .replace(/!?\[([^\]\n]{0,1000})\]\([^)\s]{0,2000}\)/g, '$1')
  .replace(BOLD, '$1')
  .replace(/(?<![\w/*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w/*])/g, '$1')
  .replace(/(?<!`)`+([^`\n]+)`+/g, '$1')

export const screenLines = (text, max, fromEnd) => {
  const all = mask(text).slice(fromEnd ? -8000 : 0, fromEnd ? undefined : 8000).replace(/\x1b\[[0-9;]*m/g, '').replace(/\t/g, '  ').split('\n').filter(l => l.trim())
  return (fromEnd ? all.slice(-max) : all.slice(0, max)).map(l => l.slice(0, 90))
}
export const resultText = content => typeof content === 'string' ? content : Array.isArray(content) ? content.filter(b => b.type === 'text').map(b => b.text).join('\n') : ''

// Code, quoted lines and tables are somebody else's words; blanked in place so positions still match
const blank = s => s.replace(/[^\n]/g, ' ')
const spoken = text => String(text ?? '')
  .replace(/^[ \t]*(```|~~~)[\s\S]*?(^[ \t]*\1[ \t]*$|(?![\s\S]))/gm, blank)
  .replace(/^[ \t]*[>|].*$/gm, blank)
// Quoted words inside a sentence are hidden from the search, not from what is shown
const unquoted = line => line.replace(/`[^`\n]*`|"[^"\n]*"|“[^”\n]*”/g, q => q[0] + 'x'.repeat(q.length - 2) + q.at(-1))
  .replace(/\b(e\.g|i\.e|vs|etc)\./gi, m => m.replaceAll('.', '_'))
const CLOSERS = /[*_"'”’)\]\s]+$/
export function sentencesOf(paragraph) {
  return paragraph.split('\n').flatMap(line => {
    const seen = unquoted(line), out = []
    let from = 0
    // Chinese and Japanese put no space after their marks
    for (const gap of seen.matchAll(/(?<=[.!?؟？][*_"'”’)\]]*)\s+|(?<=[。！？])(?=[^\s*_"'”’)\]。！？])/g)) { out.push([from, gap.index]); from = gap.index + gap[0].length }
    out.push([from, line.length])
    return out.map(([a, b]) => ({ text: line.slice(a, b), seen: seen.slice(a, b) })).filter(s => s.text.trim())
  })
}
// A sentence taken out of bold text keeps one half of the marks; a path such as src/** is left as it is
const dropMarks = s => s.replace(BOLD, '$1').replace(/(?<![\w/*`])\*\*(?![\s/*])|(?<=[^\s/*`])\*\*(?![\w/*`])/g, '')
const plain = s => dropMarks(s).trim().replace(/^([-*•]|\d+[.)]|#+)\s+/, '').replace(/^[*_]+|[*_]+$/g, '')
const isList = p => p.split('\n').every(l => /^\s*([-*•]|\d+[.)]|[A-Da-d][.)]|\*\*(option )?[A-D1-9]\b)\s|^\s{2,}\S/i.test(l))
const isAdvice = p => /^[*_\s]*(I(['’]d| would| recommend| suggest)\b|My (recommendation|pick|vote|suggestion|advice|default)\b|Recommend|Option\b|Either\b|If (you|not)\b)/i.test(p)

// "Need a hand with the rest?" asks for nothing
const isCourtesy = text => /^(need (a hand|any|help)\b|want (more\b|.*\blater\b))/i.test(text)
const marked = s => /[?؟？]$/.test(s.seen.replace(CLOSERS, '')) && !isCourtesy(plain(s.seen))
const opensAsAsk = s => [
  /^(should i|shall i|want (me|it|this|that)\b.*|do you (want|prefer)|would you (like|prefer|rather)|are you (ok|okay|fine|happy) with|can i|may i|ok to|did you mean|which one|which\b.*\bshould|(which|what|how)\b.*\b((do|would) you (want|prefer|like|rather)|should i))\b/i,
  /^(¿(quieres|prefieres|puedo|debo)|möchtest du|soll ich|veux-tu|voulez-vous|dois-je)\b/i, /^(هل (تريد|تفضل|توافق|أ)|أي.*تفضل)/, /[你您]|(よろしい|どちら).*ですか|ましょうか/,
].some(ask => ask.test(plain(s.seen)))

// "Why did it fail? The index was stale." explains; a question to the person names them or waits
const explains = (s, next) => !!next && /^(why|how|what)\b/i.test(plain(s.seen)) && !/\b(you|your|should (i|we)|or)\b/i.test(s.seen)
  && !marked(next) && !isAdvice(next.text)
const saysDone = text => /^[*_\s]*(I (did|already|went ahead)\b|I(['’]ve| have) (done|already)\b|Done\b|Yes\b|No[.,])/i.test(text) || /^[^.!?]*\banyway\b/i.test(text)

// The question the person is being asked: in the last paragraph, above the advice that ends a message, or a plain ask near the end
const LAST_PART = 8000
export function findQuestion(text) {
  const paragraphs = spoken(text).slice(-LAST_PART).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
  const all = paragraphs.map(sentencesOf)
  const answer = (i, n) => {
    const around = [...all[i].filter((_, k) => k !== n).map(s => s.text.trim()), ...paragraphs.slice(i + 1)].join(' ')
    return { question: plain(all[i][n].text), context: dropMarks(around || paragraphs[i - 1] || '') }
  }
  const last = paragraphs.length - 1
  for (let i = last; i >= 0 && i >= last - 2; i--) {
    const n = all[i].findLastIndex((s, k) => marked(s) && !explains(s, all[i][k + 1]))
    if (n >= 0) return answer(i, n)
    if (!isList(paragraphs[i]) && !isAdvice(paragraphs[i])) break
  }
  for (let i = last; i >= 0 && i >= last - 3; i--) {
    const n = all[i].findLastIndex(s => marked(s) && opensAsAsk(s))
    if (n < 0) continue
    const after = all[i][n + 1]?.text || paragraphs[i + 1] || ''
    return saysDone(after) ? null : answer(i, n)
  }
  for (let i = last; i >= 0 && i >= last - 2; i--) {
    const n = all[i].findLastIndex(s => handsOver(plain(s.seen)))
    if (n < 0) continue
    return saysDone(all[i][n + 1]?.text || paragraphs[i + 1] || '') ? null : answer(i, n)
  }
  return null
}

// A message the person typed, as opposed to one the harness or another agent put in the chat
export function isUserRow(row) {
  if (row.isMeta || row.isCompactSummary || row.isVisibleInTranscriptOnly) return false
  const text = typeof row.message?.content === 'string' ? row.message.content : resultText(row.message?.content)
  if (text.startsWith('<task-notification')) return false
  return text.startsWith('[Request interrupted') || row.origin?.kind === 'human' || (!row.origin && row.promptSource === 'sdk')
}
// The same for a message typed while the agent was busy, which is logged as a queued command
export const isUserQueued = a => a.commandMode === 'prompt' && !a.isMeta && (!a.origin || a.origin.kind === 'human')
// Text an app or another agent put in the chat under the person's name
const NOT_TYPED = /^(<(command-|local-command|bash-|task-notification|side-sessions-event|paseo-message)|\[Request interrupted)/
// A skill or a command of your own starts a turn, and opens with its message; a built-in one such as /usage opens with its name
const readCommand = text => /^<command-message>/.test(text) ? [/<command-name>([^<]*)/, /<command-args>([\s\S]*?)<\/command-args>/].map(part => part.exec(text)?.[1].trim()).filter(Boolean).join(' ') : ''
// What the person wrote, without what an app put around it; empty when they wrote nothing
export function readAsk(content) {
  const text = resultText(content).replace(/<(system-reminder|pasted_content)\b[^>]*>[\s\S]*?<\/\1\b[^>]*>/g, (_, tag) => tag === 'pasted_content' ? ' (pasted text) ' : ' ').trim()
  if (!text) return Array.isArray(content) && content.some(b => b.type === 'image') ? '(picture)' : ''
  return clip(plainWords(NOT_TYPED.test(text) ? readCommand(text) : text), 300)
}
// Commands are logged without saying who typed them
export const isCommandRow = row => !row.isMeta && /^<command-message>/.test(resultText(row.message?.content))
