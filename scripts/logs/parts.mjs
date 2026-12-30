// What each part of the office must show at each moment of the task, and in plain words what is broken when it does not.
import { USE } from './fake.mjs'

export const ASKS = { paint: 'Please paint the door blue in paint.js and run the tests', helper: 'Now have a helper count the doors', later: 'Ask me about the next colour while you go on', pick: 'Ask me which colour comes next', stop: 'Now paint the roof as well' }
export const SAYS = { paint: 'The door is blue and the tests pass.', helper: 'The helper counted one door.' }
export const QUESTION = { text: 'Which colour comes next?', options: ['Green', 'Red'] }
export const HELP = 'Count the doors'
const REPLY = USE.fresh + USE.cached + USE.output

export const PARTS = {
  list: 'The chat is missing from the office.',
  readable: 'The office says it can\'t read the log.',
  who: 'The name, the tool or the model of a chat is wrong or missing.',
  busy: 'A chat at work does not show as working.',
  idle: 'A chat that is done does not show as idle.',
  request: 'The last request of the person is missing, so "where you left off" is wrong.',
  answer: 'The finished answer is missing, so the chat is not listed as ready to read.',
  files: 'The files an agent changed are missing.',
  check: 'The result of the last test run is missing or wrong.',
  steps: 'Steps are missing, or a failed command does not show as failed.',
  tokens: 'Token counts are missing or wrong.',
  helper: 'A helper of a chat is missing or has no task.',
  helperTokens: 'The tokens of helpers are missing or wrong.',
  question: 'A question to the person is missing, so nothing says that the chat waits.',
  compacted: 'A shortened conversation is not counted.',
  stopped: 'A chat stopped by an error of the provider does not say so.',
}

const isAtWork = p => /^(working|thinking)$/.test(p?.status)
const isUse = (tokens, replies) => !!tokens && !!replies && tokens.input === USE.fresh * replies && tokens.cached === USE.cached * replies && tokens.output === USE.output * replies

// Per moment: the part, whether it is right, and what was seen instead for the run's own log
const CHECKS = {
  working: {
    list: ({ lead }) => [!!lead, 'no chat'],
    readable: ({ lead }) => [lead && !lead.doubt && !lead.isUnreadable, lead?.doubt],
    who: ({ lead, want }) => [lead?.tool === want.tool && lead.model === want.model && /^Lead · \S/.test(lead.name), [lead?.tool, lead?.model, lead?.name]],
    busy: ({ lead }) => [isAtWork(lead), lead?.status],
  },
  answered: {
    readable: ({ lead }) => [lead && !lead.doubt && !lead.isUnreadable, lead?.doubt],
    idle: ({ lead }) => [lead?.status === 'idle', lead?.status],
    request: ({ lead }) => [lead?.recall?.asked.at(-1)?.text === ASKS.paint, lead?.recall],
    answer: ({ lead, state }) => [lead?.recall?.answered?.text === SAYS.paint && state.ready.some(r => r.person === lead.id && r.text === SAYS.paint), [lead?.recall?.answered, state.ready.length]],
    files: ({ lead }) => [lead?.files.map(f => f.path).join() === 'paint.js', lead?.files],
    check: ({ lead }) => [lead?.proof?.state === 'passed' && lead.proof.command.includes('npm test'), lead?.proof],
    steps: ({ lead, want }) => [lead?.tools === want.steps && lead.log.filter(e => e.state === 'failed').length === 1, [lead?.tools, lead?.log.map(e => e.state || e.kind)]],
    tokens: ({ lead, want }) => [isUse(lead?.tokens, want.replies.paint), [lead?.tokens, want.replies]],
  },
  helper: { helper: ({ helper }) => [isAtWork(helper) && /count.the.doors/i.test(helper.task), helper && [helper.status, helper.task]] },
  helped: {
    answer: ({ lead }) => [lead?.recall?.answered?.text === SAYS.helper, lead?.recall],
    helperTokens: ({ lead, want }) => [!!want.replies.help && lead?.usage?.byHelpers === REPLY * want.replies.help && lead.usage.helpers === 1, [lead?.usage, want.replies]],
  },
  asked: { question: ({ lead, state }) => [state.needs.some(n => n.person === lead?.id && n.text === QUESTION.text), state.needs] },
  question: { question: ({ lead, state }) => [state.needs.some(n => n.person === lead?.id && n.kind === 'question' && n.text === QUESTION.text && n.options.join() === QUESTION.options.join()), state.needs] },
  compacted: { compacted: ({ lead }) => [lead?.context?.compactions === 1, lead?.context] },
  stopped: { stopped: ({ lead, state }) => [lead?.stopped === 'error' && state.needs.some(n => n.person === lead.id && n.kind === 'stopped'), [lead?.stopped, state.needs]] },
}
export const MOMENTS = Object.keys(CHECKS)

// The parts that are wrong at this moment; one that throws is wrong too
export function findBroken(state, moment, want) {
  const lead = state.people.find(p => p.lead), helper = state.people.find(p => !p.lead)
  return Object.entries(CHECKS[moment]).flatMap(([part, check]) => {
    try { const [isRight, saw] = check({ state, lead, helper, want }); return isRight ? [] : [{ part, saw: saw ?? null }] } catch (error) { return [{ part, saw: String(error) }] }
  })
}
