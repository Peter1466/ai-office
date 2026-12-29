// @ts-nocheck
// Turns a tool call into words, and into the lines shown on a worker's screen.
import { base, clip, mask, screenLines } from './text.ts'

// Turns a bare shell command into words: "cd x && W=y; go test -race ./z" reads "Running go test".
function describeCommand(command = '') {
  const isSetup = part => !part || /^(cd|export|set|echo|source|mkdir|sleep|true)\b/.test(part) || /^\w+=\S*$/.test(part)
  const part = command.split(/&&|\|\||[;\n|]/).map(p => p.trim().replace(/^[({\s]+/, '')).find(p => !isSetup(p))
  if (!part) return 'Running a command'
  const [tool, sub] = part.replace(/^(\w+=\S*\s+)+/, '').split(/\s+/), name = base(tool)
  if (/^(grep|rg|find|fd)$/.test(name)) return 'Searching the code'
  if (/^cat\s*>/.test(part)) return 'Writing files'
  if (/^(cat|sed|head|tail|less|awk|wc)$/.test(name)) return 'Reading files'
  if (/^mysql/.test(name)) return 'Querying the database'
  return `Running ${name}${/^[a-z][\w-]*$/.test(sub || '') ? ' ' + sub : ''}`
}

// Splits a script into its commands, keeping quoted text whole and handing each heredoc to the command reading it
function commandsOf(script) {
  const commands = [], heredocs = []
  let words = [], word = null, quote = '', isPiped = false, command = { stdin: '' }
  const add = c => { word = (word ?? '') + c }
  const endWord = () => { if (word !== null) words.push(word); word = null }
  const endCommand = pipes => {
    endWord()
    if (words.length) commands.push(Object.assign(command, { words, from: isPiped ? commands.at(-1) : null }))
    isPiped = pipes; words = []; command = { stdin: '' }
  }
  for (let i = 0; i < script.length; i++) {
    const c = script[i], next = script[i + 1]
    if (quote) {
      if (c === quote) quote = ''
      else if (quote === '"' && c === '\\' && '"\\$`'.includes(next)) { add(next); i++ } else add(c)
    } else if (c === '"' || c === "'") { quote = c; add('') }
    else if (c === '\\') { if (next !== '\n') add(next || ''); i++ }
    else if (c === '#' && word === null) { while (i + 1 < script.length && script[i + 1] !== '\n') i++ }
    else if (c === '<' && next === '<' && script[i + 2] !== '<') {
      const tag = /^<<-?[ \t]*(['"]?)([\w-]+)\1/.exec(script.slice(i, i + 80))
      if (tag) { heredocs.push({ command, tag: tag[2] }); i += tag[0].length - 1 } else add(c)
    } else if (c === ' ' || c === '\t') endWord()
    else if (c === '\n') {
      endCommand(false)
      for (const { command: reader, tag } of heredocs.splice(0)) {
        const end = new RegExp(`^[ \\t]*${tag}[ \\t]*$`, 'm').exec(script.slice(i + 1))
        const length = end ? end.index : script.length
        reader.stdin += script.slice(i + 1, i + 1 + length)
        i += length + (end ? end[0].length : 0)
      }
    } else if (c === '&' && (word?.endsWith('>') || next === '>')) add(c)
    else if (';&|()`'.includes(c) && !(c === '(' && word?.endsWith('$'))) { endCommand(c === '|' && next !== '|'); if (next === c && (c === '&' || c === '|')) i++ }
    else if (c === '(') { word = word.slice(0, -1) || null; endCommand(false) }
    else add(c)
  }
  endCommand(false)
  return commands
}

const WRAPPERS = /^(env|time|timeout|nohup|sudo|exec|command|then|do|else|if|while|!|\{|xargs|\d+[smhd]?|-\S*|\w+=.*)$/
const SHELLS = /^(bash|sh|zsh|ssh|eval)$/
const LOCAL = /^(localhost|127\.0\.0\.1|::1|0\.0\.0\.0)$/
const WRITE = /^[\s(]*(insert\s+((low_priority|delayed|ignore)\s+)*into|update\s+[\w.`]+\s+(((as\s+)?\w+\s+)?set|((as\s+)?\w+\s+)?((inner|left|right|cross)\s+(outer\s+)?)?join\b[\s\S]*?\bset)|delete\s+([\w.`]+(\.\*)?(\s*,\s*[\w.`]+(\.\*)?)*\s+)?from|replace\s+into|alter\s+table|drop\s+(table|index|database|view)|truncate\s+(table\s+)?[\w.`]|create\s+(or\s+replace\s+)?(table|index|unique|view)|rename\s+table|load\s+(data|xml))\b/i
// A guess from the text: a statement that starts with a writing verb, so SHOW, EXPLAIN and DESCRIBE never count
const isWriting = sql => sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, ' ').replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, "''").split(';').some(s => WRITE.test(s))

const valueAfter = (args, short, long) => {
  for (let i = 0; i < args.length; i++) {
    if (new RegExp(`^-[a-zA-Z]*${short}$`).test(args[i]) || args[i] === long) return args[i + 1] || ''
    if (args[i].startsWith(long + '=')) return args[i].slice(long.length + 1)
    if (args[i].startsWith('-' + short)) return args[i].slice(2)
  }
  return ''
}

// Every database call a script makes, each with its own host and its own SQL
function callsOf(script, vars = {}, depth = 0) {
  const calls = [], files = {}, functions = {}
  const expand = w => w.replace(/\$\{?(\w+)\}?/g, (all, name) => vars[name] ?? all)
  for (const command of commandsOf(script)) {
    let words = command.words.map(expand)
    const out = words.indexOf('>'), isCat = base(words[0]) === 'cat'
    if (isCat && out > 0 && command.stdin) files[words[out + 1]] = command.stdin
    // A shell function wrapping the client gets its SQL where it is called
    const shell = functions[words[0]]
    if (shell) calls.push({ host: shell.host, isWrite: words.slice(1).some(isWriting) })
    if (words.every((w, i) => /^\w+=/.test(w) || (i === 0 && w === 'export'))) {
      for (const w of words) { const at = w.indexOf('='); if (at > 0) vars[w.slice(0, at)] = w.slice(at + 1) }
    }
    if (depth < 3) for (const [i, w] of words.entries()) {
      const inner = /\$\(([\s\S]*)\)/.exec(w)?.[1] || (i && words.slice(0, i).some(x => SHELLS.test(base(x))) && /\b(mysql|psql)\b/.test(w) && /\s/.test(w) && w)
      if (inner) calls.push(...callsOf(inner, vars, depth + 1))
    }
    // A variable holding "mysql -h ..." is the command itself
    words = words.flatMap((w, i) => i === 0 && command.words[0].startsWith('$') ? w.split(/\s+/) : [w])
    const at = words.findIndex(w => /^(mysql|mariadb|psql|python3?)$/.test(base(w)) || /^\$\([\s\S]*\bmysql\b[\s\S]*\)$/.test(w))
    // "docker exec name mysql" runs the client too; "command -v mysql" only looks for it
    if (at < 0 || words[at - 1] === '-v' || !(/^(docker|kubectl)$/.test(words[0]) || words.slice(0, at).every(w => WRAPPERS.test(w)))) continue
    const name = words[at].startsWith('$') ? 'mysql' : base(words[at]), args = words.slice(at + 1), env = Object.fromEntries(words.slice(0, at).filter(w => /^\w+=/.test(w)).map(w => w.split('=')))
    if (name.startsWith('python')) {
      const code = command.stdin || valueAfter(args, 'c', '--command')
      if (!/(pymysql|connector)\.connect\(/.test(code)) continue
      const sql = [...code.matchAll(/("{3}|'{3})([\s\S]*?)\1|"((?:\\.|[^"\\\n])*)"|'((?:\\.|[^'\\\n])*)'/g)].map(m => m[2] ?? m[3] ?? m[4])
      calls.push({ host: /[\w.-]+\.rds\.amazonaws\.com/.exec(code)?.[0] || '', isWrite: sql.some(isWriting) })
      continue
    }
    const isPg = name === 'psql', from = command.from
    const piped = from ? /^(echo|printf)$/.test(base(from.words[0])) ? from.words.slice(1).map(expand).join(' ') : from.stdin : ''
    const sql = [isPg ? valueAfter(args, 'c', '--command') : valueAfter(args, 'e', '--execute'), command.stdin, piped, files[args[args.indexOf('<') + 1]] || '']
    const host = valueAfter(args, 'h', '--host') || args.find(a => a.includes('://')) || env.MYSQL_HOST || env.PGHOST || vars.MYSQL_HOST || vars.PGHOST || ''
    calls.push({ host, isWrite: sql.some(isWriting) })
    const wrapper = new RegExp(`(\\w+)\\s*\\(\\)\\s*\\{[^}]*\\b${name}\\b`).exec(script)?.[1]
    if (wrapper && args.some(a => /^\$[@*1]/.test(a))) functions[wrapper] = { host }
  }
  return calls
}

// Which shared database a shell command talks to; a local or unknown one stays at the desk.
export function databaseOf(script = '', description = '') {
  if (!/mysql|psql|mariadb|connect\(/.test(script)) return null
  const bySaying = /\b(prod|production|live) (db|database)\b/i.test(description) ? 'prod' : /\bstaging\b/i.test(description) ? 'staging' : null
  const kindOf = host => host.startsWith('staging-') ? 'staging' : 'prod'
  // A host this cannot read (set by a file, say) is taken from the script only when the script names one kind
  const named = new Set((script.match(/[\w.-]+\.rds\.amazonaws\.com/g) || []).map(kindOf))
  const fallback = bySaying || (named.size === 1 ? [...named][0] : null)
  const calls = callsOf(script).map(c => {
    const host = /[\w.-]+\.rds\.amazonaws\.com/.exec(c.host)?.[0]
    return { ...c, kind: LOCAL.test(c.host) ? null : host ? kindOf(host) : fallback }
  }).filter(c => c.kind)
  if (!calls.length) return null
  const kind = calls.some(c => c.kind === 'prod') ? 'prod' : 'staging'
  return { kind, isWrite: calls.some(c => c.kind === kind && c.isWrite) }
}

export function describeTool(name, input = {}) {
  const at = (kind, text) => ({ kind, text: clip(mask(text)) })
  switch (name) {
    case 'Bash': {
      const does = describeCommand(input.command), db = databaseOf(input.command, input.description)
      if (db) return { ...at(db.kind, input.description || `Querying the ${db.kind} database`), isWrite: db.isWrite }
      return at(/^(Searching|Reading)/.test(does) ? 'read' : 'terminal', input.description || does)
    }
    case 'Read': return at('read', `Reading ${base(input.file_path)}`)
    case 'Edit': case 'NotebookEdit': return at('code', `Editing ${base(input.file_path || input.notebook_path)}`)
    case 'Write': return at('code', `Writing ${base(input.file_path)}`)
    case 'Grep': case 'Glob': return at('read', `Searching for ${input.pattern || 'files'}`)
    case 'Agent': case 'Task': return at('team', `Briefing a teammate: ${input.description || 'new task'}`)
    case 'SendMessage': return at('team', 'Messaging a teammate')
    case 'SubagentHandback': return at('team', 'Handing in the report')
    case 'AskUserQuestion': return { ...at('ask', input.questions?.[0]?.question || 'Has a question for you'), asks: true }
    case 'ExitPlanMode': return { ...at('ask', 'Waiting for plan approval'), asks: true }
    case 'WebSearch': return at('web', `Searching the web: ${input.query || ''}`)
    case 'WebFetch': return at('web', `Reading ${input.url || 'a web page'}`)
    case 'Skill': return at('read', `Following the ${input.skill || ''} playbook`)
    case 'ToolSearch': return at('read', 'Looking for the right tool')
  }
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name)
  if (mcp) {
    const server = mcp[1].replace(/^claude_ai_|^plugin_/, '').replace(/_/g, ' ')
    return at('web', `${server}: ${mcp[2].replace(/_/g, ' ')}`)
  }
  return at('terminal', name)
}

// The part of a tool call worth putting on the worker's screen.
export function peekAt(name, input = {}) {
  const at = (title, lines = []) => ({ title: clip(mask(title), 80), lines, out: [] })
  switch (name) {
    case 'Bash': return { ...at(input.description || 'Terminal', screenLines(String(input.command ?? '').split('\n').map(l => l.replace(/^\s*cd [^&;|]+(&&|;)?\s*/, '')).join('\n'), 8)), isShell: true }
    case 'Edit': return at(base(input.file_path), [...screenLines(input.old_string, 3).map(l => '-' + l), ...screenLines(input.new_string, 9).map(l => '+' + l)])
    case 'Write': return at(base(input.file_path), screenLines(input.content, 9).map(l => '+' + l))
    case 'Read': return at(base(input.file_path))
    case 'Grep': case 'Glob': return at(input.path ? `Searching ${base(input.path)}` : 'Searching the project', screenLines(input.pattern, 1))
    case 'Agent': case 'Task': return at(input.description || 'New task', screenLines(input.prompt, 6))
    case 'SendMessage': return at(`To ${input.to || 'a teammate'}`, screenLines(typeof input.message === 'string' ? input.message : '', 6))
    case 'SubagentHandback': return at('Report', screenLines(input.message, 8))
    case 'WebSearch': return at('Web search', screenLines(input.query, 1))
    case 'WebFetch': return at('Browser', screenLines(input.url, 1))
  }
  return undefined
}
