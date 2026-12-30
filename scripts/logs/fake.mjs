// A model server on localhost that plays fixed stories, speaking both the Anthropic and the OpenAI protocol.
import http from 'node:http'

// Every reply reports the same use, so what a chat should have used is a count of its replies
export const USE = { fresh: 1200, cached: 300, output: 50 }
const STREAM = { 'content-type': 'text/event-stream' }

const textOf = content => typeof content === 'string' ? content : Array.isArray(content) ? content.map(b => b?.text || b?.encrypted_content || '').join('\n') : ''
// What was sent so far, the same for both protocols: who spoke, and what they said
const listTurns = body => (body.messages || body.input || []).map(m => ({ isModel: m.role === 'assistant' || /^(custom_tool_call|function_call)$/.test(m.type), text: textOf(m.content), result: m.type?.endsWith('_output') ? textOf(m.output) : Array.isArray(m.content) ? m.content.filter(b => b.type === 'tool_result').map(b => textOf(b.content)).join('\n') : '' }))
// What the tools answer to a call of something they do not have
const NO_TOOL = /unsupported (custom tool )?call|no such tool|unknown tool|is not a function/i

// The story whose request came last, and how many of its steps the model has already taken
function findPlace(body, stories) {
  const turns = listTurns(body)
  for (let i = turns.length - 1; i >= 0; i--) {
    const story = !turns[i].isModel && stories.find(s => turns[i].text.includes(s.asks))
    if (story) return { story, step: turns.slice(i).filter(t => t.isModel).length, isRefused: turns.slice(i).some(t => NO_TOOL.test(t.result)) }
  }
  return {}
}

function writeEvents(res, events) {
  res.writeHead(200, STREAM)
  for (const e of events) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)
  res.end()
}

function replyAsClaude(res, body, step, id) {
  const block = step.say ? { type: 'text', text: step.say } : { type: 'tool_use', id: `toolu_${id}`, name: step.call, input: step.input }
  const usage = { input_tokens: USE.fresh - 200, cache_creation_input_tokens: 200, cache_read_input_tokens: USE.cached, output_tokens: USE.output }
  const stop_reason = step.say ? 'end_turn' : 'tool_use', message = { id: `msg_${id}`, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage }
  if (!body.stream) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ...message, content: [block], stop_reason })) }
  writeEvents(res, [
    { type: 'message_start', message: { ...message, usage: { ...usage, output_tokens: 1 } } },
    { type: 'content_block_start', index: 0, content_block: step.say ? { type: 'text', text: '' } : { ...block, input: {} } },
    { type: 'content_block_delta', index: 0, delta: step.say ? { type: 'text_delta', text: step.say } : { type: 'input_json_delta', partial_json: JSON.stringify(step.input) } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: USE.output } },
    { type: 'message_stop' },
  ])
}

function replyAsCodex(res, step, id) {
  const item = step.say ? { type: 'message', id: `msg_${id}`, role: 'assistant', status: 'completed', phase: 'final_answer', content: [{ type: 'output_text', text: step.say, annotations: [] }] }
    : step.script ? { type: 'custom_tool_call', id: `ctc_${id}`, call_id: `call_${id}`, name: 'exec', input: step.script, status: 'completed' }
    : { type: 'function_call', id: `fc_${id}`, call_id: `call_${id}`, name: step.call, ...(step.namespace && { namespace: step.namespace }), arguments: JSON.stringify(step.input), status: 'completed' }
  const input_tokens = USE.fresh + USE.cached
  const usage = { input_tokens, input_tokens_details: { cached_tokens: USE.cached }, output_tokens: USE.output, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: input_tokens + USE.output }
  writeEvents(res, [{ type: 'response.created', response: { id: `resp_${id}` } }, { type: 'response.output_item.done', output_index: 0, item }, { type: 'response.completed', response: { id: `resp_${id}`, usage } }])
}

// "hold" is called before a step that names a moment, and the reply waits for it. "refused" lists what a tool tried to reach elsewhere, "model" is the one it asked for
export async function startFake(stories, hold) {
  const fake = { replies: {}, refused: [], unknown: 0, notPlayed: new Set(), model: '', url: '', close: () => { server.close(); server.closeAllConnections() } }
  let count = 0
  async function answer(req, res, body) {
    const isClaude = /\/v1\/messages(\?|$)/.test(req.url), isCodex = /\/responses$/.test(req.url)
    if (req.method !== 'POST' || !(isClaude || isCodex)) { res.writeHead(404); return res.end('{}') }
    const id = `log${++count}`, { story, step: at, isRefused } = findPlace(body, stories), step = story?.steps[at] || { say: story?.after || 'Fine.' }
    if (story) fake.model ||= String(body.model || ''); else fake.unknown++
    if (isRefused) fake.notPlayed.add(story.name)
    if (step.hold) await hold(step.hold)
    if (step.fail) { res.writeHead(step.fail, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'Made-up refusal' } })) }
    if (story) fake.replies[story.name] = (fake.replies[story.name] || 0) + 1
    isClaude ? replyAsClaude(res, body, step, id) : replyAsCodex(res, step, id)
  }
  const server = http.createServer((req, res) => {
    // A proxied request names a whole address
    if (/^https?:/.test(req.url)) { fake.refused.push(new URL(req.url).host); res.writeHead(403); return res.end() }
    const parts = []
    req.on('data', d => parts.push(d)).on('end', () => {
      let body = {}
      try { body = JSON.parse(Buffer.concat(parts).toString('utf8')) } catch { /* no body, or none of ours */ }
      answer(req, res, body).catch(() => res.destroy())
    })
  })
  server.on('connect', (req, socket) => { fake.refused.push(req.url); socket.on('error', () => {}); socket.end('HTTP/1.1 403 Forbidden\r\n\r\n') })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  fake.url = `http://127.0.0.1:${server.address().port}`
  return fake
}
