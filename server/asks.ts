// @ts-nocheck
// Tells whether a sentence without a question mark hands the next move to the person. In doubt it does not: a false alarm costs more than a miss.

const DO_IT = 'go ahead|proceed|continue|go on|start|merge|push|deploy|run|commit|publish|resume'
const YOUR_WORD = 'approval|ok|okay|go[- ]ahead|answer|reply|decision|confirmation|choice|input|permission|sign[- ]off|word|call|help|password|say'
const I_WILL = String.raw`\bi(?:['’]ll| will| can)\b`
const NO_VERB = 'all|both|once|with|in|after|then|on|for|at|from|if|when|while|as|and|but|so|now|also|since|until|by|to|of|per|only|not|either|neither|here|there|half|though|given|like|unlike|under|over|about|before|during|without|within|we|i|it|that|what|which|found|built|made|wrote|ran|left|kept|put|set|cut|took|got|did|gave|where|who|how|because|even|just|instead'
const DECIDES = '(?:confirm|approve|decide|choose|pick|agree|reply|answer|say|give|tell|send|respond|select|sign)(?:d|ed)?'
// Where a clause can start; "asked him to tell me" is not one
const CLAUSE = String.raw`(?:^|[,;:.()—–]\s*|\s-\s+|\b(?:so|and|then|but|or)\s+)(?:(?:please|just|either|kindly)\s+)*`
// "Approve" is mostly said of others: it asks at the start, after "please", or after what I am about to do
const APPROVE = String.raw`(?:^(?:just )?|(?<!\bto )\bplease |^(?:before|if|when|once|so|for|to)\b[^,:]*\b(?:i|me|my)\b[^,:]*[,:]\s*)`

const LEAVE = '(?:paste|share|post|drop|send|put|attach|upload)'

// What the person is to tell or send me. Said under an "if", it is for later
const TO_ME = [
  // Tell me which, whether, when it is done
  String.raw`${CLAUSE}(?:let me know|tell me|show me) (?:which\b|what (?!you think|else|you make)|where\b|who\b|how (?:you(?:['’]d| would)? (?:like|want|prefer)|to (?:${DO_IT})|i should)|whether (?:to|i should|we should|you want me to)\b|(?:whether|if)\b.* or\b(?! any)|if (?:i|we) should (?:${DO_IT})\b|if you want me to (?:${DO_IT})\b|to (?:${DO_IT}|follow|use)\b|(?:once|when) (?:it|that|you|they|the)\b|\w+ or \w+\W*$)`,
  String.raw`${CLAUSE}(?:let me know|tell me|ping me|say so|say the word)(?:,? and|,? then) ${I_WILL}`,
  // Give me what is missing
  String.raw`${CLAUSE}(?:send|give|copy|forward|get|hand|paste|point|show) (?:me|over)\b`,
  // "I'll watch it and post the result here" is mine to do, and "Drop the file here and the import starts" says how something works
  String.raw`^(?!.*(?:\b(?:i|we|will)\b|['’]ll\b).*\b${LEAVE}\b.* here\b)(?:.*?)${CLAUSE}${LEAVE}\b.* here\b(?!,? and (?:the|it|its|they|this|that|an?)\b)`,
  String.raw`${CLAUSE}(?:share|send|provide|give|run|add|install|restart|open|log in|sign in)\b.*\b(?:so (?:that )?i can|before i)\b`,
].map(ask => new RegExp(ask, 'i'))
const IS_IF = /^(?:(?:and|but|or|so|also),?\s+)?if\b|[,;:—–(]\s*(?:(?:and|but|or|so)\s+)?if\b/i
const ENGLISH = [
  String.raw`^(?:please )?(?:attach|add|grant|provide|share|start|restart|upload|paste|enable|unlock|connect|install|choose|pick|select|decide|say|reply|respond|confirm|approve|allow|log in|sign in|export|open|run|set|create)\b.*\b(?:and|then|so) ${I_WILL}`,
  String.raw`(?:^|[,;:—–]\s*|\b(?:so|and)\s+)please (?:pick|choose|decide|confirm|approve|provide|share|send|paste|grant|unlock|log in|sign in|answer|reply)\b`,
  String.raw`^(?:could|can|will) you\b`, String.raw`^which\b.*\b(?:do|would|should) (?:you|i)\b`,
  // "Close it and I'll go on", with any verb that is not a word of another kind
  String.raw`^(?!(?:\w+(?:ed|ing|s)|${NO_VERB})\b)[a-z]+ (?:it|the|your|one|me|them|this|that|an?)\b.*\band ${I_WILL}`, String.raw`:\s*your (?:call|choice|decision|pick)\W*$`, String.raw`\bonly you know\b`,
  String.raw`^(?:please )?(?:click|press|tap|open|run|merge|approve|confirm|accept|allow|choose|pick|set|switch|turn|enable|add|enter|type|log in|sign in|create|delete)\b.*\bonly you can\b`,
  // One word is enough
  String.raw`^(?:pick|choose) \w+ or \w+\W*$`, String.raw`${CLAUSE}(?:reply|respond|answer|type|say|write) (?:with\b|["“${'`'}*]|yes\b|no\b|ok\b|go\b).*(?:${I_WILL}|\byou (?:want|prefer)\b|\bto (?:${DO_IT})\b)`,
  String.raw`${APPROVE}(?:confirm|approve)(?:\W*$|, or\b|\b.*\b(?:before (?:i|we)|so (?:that )?(?:i|we) can)\b| (?:whether|which|that i (?:can|should|may))\b)`, String.raw`^before i\b[^,]*,\s*(?:please )?(?:confirm|approve|check|tell|choose|pick|decide)\b`,
  String.raw`^(?:it['’]s )?your (?:call|choice|decision|pick|move|turn)(?:\s*[:—–]|\W*$| (?:whether|which)\b)`, String.raw`^(?:decision needed|over to you|question for you)\b`, String.raw`\b(?:is|are) yours to (?:approve|decide|make|choose)\b`,
  // I can't go on
  String.raw`\bi(?:['’]m| am)? (?:still |only |just |now )?need (?:your?\b|the\b|an?\b|it\b|one\b|two\b|three\b|them\b|[\w.-]+['’]s\b|to (?:know|see|hear)\b)(?!.*\bnothing\b)`, String.raw`\bneed from you\b`, String.raw`\bi['’]d like (?:your\b|you to\b)`,
  String.raw`(?:^|\bi(?:['’]m| am) |\band |[,;:—–]\s*)(?:still |now )?(?:waiting (?:for|on)|awaiting) you(?:\W*$|r (?:${YOUR_WORD})\b)`, String.raw`\bi(?:['’]ll| will) wait (?:for|on|until) you`, String.raw`\bi(?:['’]m| am) waiting for an? (?:explicit |clear |written )?(?:yes|ok|okay|go)\b`, String.raw`\bi(?:['’]ll| will)\b.*\b(?:once|as soon as|after|when) you(?:['’](?:re|ve)| are| have)\b`,
  String.raw`\bi(?:['’]m| am) (?:blocked|stuck)\b(?! by (?:ci|the build))`, String.raw`\bi(?:['’]m| am) (?:holding|pausing|stopping)\b(?:(?! back).)*\byou\b`,
  // Not when the work is over, or when it is somebody else who pauses
  String.raw`^(?!.*\b(?:completed?|done|finished|merged|nothing (?:left|more|else))\b).*\bi(?:['’]m| am) (?:holding|pausing|stopping)(?: (?:it|work|right|just|up|off))* here\W*$`,
  // "Then I'll do the rest once you agree" is the plan, told after an ask or without one
  String.raw`^(?!then\b).*\b(?:i(?:['’]ll| will)|i(?:['’]m| am)|holding|nothing|won['’]t)\b.*\b(?:until|as soon as|once|after|when) you(?:['’]ve| have)? ${DECIDES}\b`,
  String.raw`^(?:once|as soon as|after|when|if) you(?:['’]ve| have)? (?:confirm|approve|decide|choose|pick|agree|reply|answer)(?:d|ed)?\b[^,]{0,80},\s*${I_WILL}`,
  String.raw`\bi (?:can['’]t|cannot|can not) (?:continue|go on|proceed|finish|start|go further)\b.*\b(?:without|until|unless)\b.*\byour?\b`,
  String.raw`\bi['’]d rather you\b`, String.raw`${CLAUSE}come back here\b`, String.raw`\bfor me before i\b`,
].map(ask => new RegExp(ask, 'i'))
// Kind words, offers, and what is for later or for others
const COURTESY = /\bif (?:you (?:need|want(?! me to (?:go|proceed|continue|start|merge|push|deploy|run|commit|publish)\b)|have|run into|notice|see|spot|hit|ever|get|find|feel|would|prefer|['’]d)|you['’]d|any|some|it (?:breaks|fails|happens))|\banything (?:else|more|looks|feels)\b|\bany (?:questions?|other|issues?|problems?|trouble)\b|\b(?:happy|glad) to\b|\bfeel free\b|\b(?:and|then) i(?:['’]ll| will| can) also\b|\bno (?:rush|need)\b|\bwhenever\b|\blater\b|\bnext time\b|\bin the future\b|\bwhat you think\b/i

const WORD_ARABIC = 'موافقتك|ردك|جوابك|قرارك|تأكيدك|تاكيدك|اختيارك|إذنك|اذنك|رأيك النهائي'
const TELL_ARABIC = String.raw`(?:[أا]خبرني|خبرني|قل لي|قولي لي|قلي|قللي|[أا]علمني|[أا]بلغني|بلغني|احكيلي)`
// Where an Arabic clause can start; "and" and "then" are written onto the next word
const START = String.raw`(?:^|[،,؛;:.]\s*(?:[وفث]م?\s*)?|\s(?:و|ف|ثم |أو ))(?:(?:من فضلك|رجاء|لو سمحت|فضلا|بس|لطفا)[،,]?\s*)?`
const ARABIC = [
  String.raw`${START}${TELL_ARABIC}(?:\s+(?!إذا|اذا|لو|ما رأيك|إن\s)|\W*$)`, String.raw`${START}(?:[أا]رسل|ابعث|ابعت|[أا]عط|عطي|زود|حدد|[أا]رفق|[أا]كد|وضح|انسخ|امنح)(?:ني|لي|\s+لي|\s+إلي)(?:\s|$)`,
  String.raw`^(?:اختر|اختاري|اختار|حدد)\s.*\s(?:وسأ|وسوف|وب|حتى أ|لأ)`, String.raw`^(?:يرجى|الرجاء|أرجو|ارجو)\s.*(?:قبل أن أ|حتى أ|كي أ|\sلأ|سأ)`, String.raw`\sحتى أتمكن\s`, String.raw`^(?:يرجى|الرجاء|أرجو|ارجو)\s+(?:التأكيد|الموافقة|الاختيار|التحديد|الرد)\W*$`,
  String.raw`(?:^|\s)[وف]?(?:أنتظر|انتظر|ننتظر|ناطر|بانتظار|في انتظار)\s+(?:${WORD_ARABIC})`, String.raw`(?:^|\s)[وف]?(?:أحتاج|احتاج|بحتاج|نحتاج)\s+(?:إلى\s+|الى\s+)?(?:${WORD_ARABIC}|أن ت|منك)`,
  String.raw`(?:القرار|الخيار|الاختيار)\s+(?:لك|عندك|بيدك)`, String.raw`(?:بعد|عند)\s+(?:${WORD_ARABIC})\s*[،,]?\s*سأ`, String.raw`(?:لا (?:أستطيع|يمكنني|أقدر)|ما (?:بقدر|فيني))\s+(?:المتابعة|الإكمال|أن أكمل|كمل|أكمل)`,
  String.raw`(?:^|\s)لازم ت(?:ختار|قرر|حدد|أكد)`, String.raw`(?:لحد ما|حتى|لحتى) ت(?:رد|قرر|ختار|ؤكد|وافق)`,
].map(ask => new RegExp(ask))
const COURTESY_ARABIC = /(?:إذا|اذا|لو|إن)\s+(?:احتجت|أردت|اردت|كان لديك|كان عندك|رغبت|بدك|حابب|واجهت|لاحظت|عندك|في شي)|أي (?:شيء|شي|سؤال|أسئلة) (?:آخر|ثاني|تاني)|لا تتردد/

// A sentence longer than this is no plain ask, and slow to look through
const LONGEST = 400
export function handsOver(sentence) {
  if (sentence.length > LONGEST) return false
  const text = sentence.replace(/\*\*|__|[\u064b-\u0652]/g, '')
  return (!COURTESY.test(text) && (ENGLISH.some(ask => ask.test(text)) || (!IS_IF.test(text) && TO_ME.some(ask => ask.test(text))))) || (!COURTESY_ARABIC.test(text) && ARABIC.some(ask => ask.test(text)))
}
