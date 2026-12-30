// @ts-nocheck
// What may be allowed once or denied from the panel: one shell command, shown whole. In doubt there are no buttons.
import { createHash } from 'node:crypto'
import { canReachProduction, spellOut } from './describe.ts'
import { isAbsolute, tidy } from './paths.ts'
import { settings } from './settings.ts'
import { mask } from './text.ts'

// A tool stays off until a real allow and a real deny were tried with it
export const decidable = { claude: false, codex: false }

const LONGEST = { command: 2000, folder: 500, says: 500 }
// Anything newer in a request could change what is allowed, and is not shown
const PARTS = new Set(['id', 'provider', 'name', 'kind', 'title', 'description', 'input', 'detail', 'suggestions', 'actions', 'metadata'])
const FIELDS = { claude: new Set(['command', 'description', 'timeout', 'run_in_background', 'dangerouslyDisableSandbox']), codex: new Set(['command', 'cwd']) }
const NAMES = { claude: 'Bash', codex: 'CodexBash' }
// Characters that show nothing, look like a plain space, or turn the reading direction, as every right-to-left letter does
const HIDDEN = /[^\P{C}\n\t]|[\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]|[^\P{Zs} ]|[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefe\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u
// Enough empty room to push the rest out of sight
const GAP = / {40}|\t{10}|(\n[ \t]*){6}/
// Codex's own way to write a shell call: one quoted word with nothing escaped in it
const CODEX_SHELL = /^(?:\/bin\/)?(?:zsh|bash|sh) -l?c (?:'([^']*)'|"([^"\\$`]*)"|([\w@%+=:,./-]+))$/

const RISKS = [
  /\b(rm|rmdir|unlink|rmtree|rmSync|shred|mkfs\S*|dd|fdisk|diskutil|shutdown|reboot|halt|kill|pkill|killall|crontab|launchctl|systemctl)\b/, /\bfind\b[\s\S]*\s-(delete|exec\w*|ok\w*)\b/, /\bxargs\b/, /\bos\.remove\b/,
  /\b(sudo|doas|su|eval)\b/, /\bch(mod|own|grp)\b/, />\s*\/(dev|etc|usr|bin|sbin|System|Library)\//, /\|\s*(\S*\/)?(env\s+)?(ba|z|da|k|fi)?sh\b/, /\|\s*(\S*\/)?(python\d*|node|perl|ruby|php|osascript)\b/, /\b(curl|wget)\b[\s\S]*(\bsh\b|\bbash\b|\bzsh\b|\s-(X|d|F|T)\b|--(data|request|form|upload)\S*)/, /(<\(|\$\(|`)\s*(curl|wget)\b/,
  /\bgit\b[\s\S]*\bpush\b[\s\S]*(\s-\w*[fd]|--(force|delete|mirror|prune)|\s\+|\s:)/, /\bgit\b[\s\S]*\b(reset|clean|restore|checkout|switch|rebase|merge|filter-branch|filter-repo|reflog|gc|update-ref|stash)\b/, /\bgit\b[\s\S]*\b(branch|tag|remote|worktree)\b[\s\S]*(\s-[dDfM]\b|--(delete|force)|\bremove\b|\bprune\b)/,
  /\bgh\b[\s\S]*\b(merge|delete|close|release|api|secret|workflow|run)\b/, /\b(drop|delete|truncate|alter|update|insert|replace|grant|revoke|flushall|flushdb)\b/i,
  /\b(kubectl|oc)\b[\s\S]*\b(delete|apply|create|replace|patch|scale|drain|cordon|rollout|exec|edit|set)\b/, /\bhelm\b[\s\S]*\b(install|upgrade|uninstall|rollback|delete)\b/, /\b(terraform|tofu|terragrunt|pulumi|cdk)\b[\s\S]*\b(apply|destroy|import|state|up|deploy)\b/,
  /\b(aws|gcloud|az|doctl|heroku|flyctl|fly|vercel|netlify|wrangler|firebase)\b/, /\b(docker|podman)\b[\s\S]*\b(rm|rmi|prune|down|kill|stop|push)\b/,
  /\b(publish|deploy|unpublish|migrate|release|uninstall)\b/i, /\b(twine|gem|cargo|docker)\b[\s\S]*\b(upload|push|yank)\b/,
]
export const isRisky = command => [command, spellOut(command)].some(text => RISKS.some(risk => risk.test(text)))

// Whether a text reads on the page exactly as it is
const isPlain = (text, longest) => typeof text === 'string' && text.length <= longest && !HIDDEN.test(text) && !GAP.test(text) && mask(text) === text
const isFlag = value => value === undefined || typeof value === 'boolean'

function readClaude({ input, detail, metadata }, { folder, logged }) {
  const { command, description, timeout, run_in_background, dangerouslyDisableSandbox } = input
  if (!metadata?.toolUseId || detail.cwd !== undefined || !isFlag(run_in_background) || !isFlag(dangerouslyDisableSandbox)) return null
  if (timeout !== undefined && !Number.isFinite(timeout)) return null
  // Its log holds the same call, written by the agent itself
  if (command !== detail.command || command !== logged) return null
  return { command, folder, says: description ?? '', isBackground: !!run_in_background, isOutsideSandbox: !!dangerouslyDisableSandbox }
}
// Paseo does not pass on why Codex asks, so the wider reading is shown: outside its sandbox
function readCodex({ id, input, detail, metadata, description }, { isWidened }) {
  const { command, cwd } = input, inner = CODEX_SHELL.exec(command), shown = inner ? inner[1] ?? inner[2] ?? inner[3] : command
  // Another id is a second question about the same step: a retry, or text typed into a running program
  if (isWidened || !metadata?.itemId || id !== `permission-${metadata.itemId}`) return null
  if (shown !== detail.command || (detail.cwd !== undefined && detail.cwd !== cwd)) return null
  return { command: shown, folder: cwd, says: description ?? '', isBackground: false, isOutsideSandbox: true }
}

// What was answered from here, by chat and request; never offered or sent again
const decided = new Map()
const keyOf = (agentId, request) => `${agentId}:${request.id}`
export const noteDecided = (agentId, request, status) => decided.set(keyOf(agentId, request), status)
export const isAnswered = (agentId, request) => decided.get(keyOf(agentId, request)) === 'sent'

// The command as the panel may show it with buttons, or nothing. "chat" is what is known apart from the request
export function readPermission(request, chat) {
  const { tool, agentId } = chat, { input, detail } = request
  if (!settings().decide || !decidable[tool] || !agentId || decided.has(keyOf(agentId, request))) return null
  if (request.kind !== 'tool' || request.provider !== tool || request.name !== NAMES[tool] || detail?.type !== 'shell' || !input) return null
  if (!Object.keys(request).every(part => PARTS.has(part)) || !Object.keys(input).every(field => FIELDS[tool].has(field))) return null
  // Neither tool offers choices for a command, so what a plain allow would pick is not known
  if (request.actions?.length) return null
  const shown = tool === 'claude' ? readClaude(request, chat) : readCodex(request, chat)
  if (!shown || !Object.entries(LONGEST).every(([part, longest]) => isPlain(shown[part], longest))) return null
  if (!shown.command.trim() || !isAbsolute(tidy(shown.folder)) || canReachProduction(shown.command)) return null
  const permission = { ...shown, isRisky: isRisky(shown.command) }
  return { ...permission, seal: createHash('sha256').update(JSON.stringify([agentId, request.id, tool, input.timeout ?? null, permission])).digest('hex') }
}
