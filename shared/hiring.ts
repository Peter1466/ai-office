// What the lead is told about its next helpers: one function writes the text the page previews and the server sends.
export const CLAUDE_MODELS = ["sonnet", "opus", "haiku", "fable"];
export const CLAUDE_EFFORTS = ["low", "medium", "high", "xhigh", "max"];

// The way Paseo writes them: "Extra high", and otherwise only the first letter large
export function nameEffort({ id, label }: { id: string; label?: string }) {
  const words = (label ?? id).trim().replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").toLowerCase();
  return /^(xhigh|extra ?high)$/.test(words) ? "Extra high" : words.charAt(0).toUpperCase() + words.slice(1);
}

// An empty model and effort hands the choice back to the lead
export function sayHire({ role, model, effort, isCodex }: { role: string; model: string; effort: string; isCodex: boolean }) {
  const helper = role ? `"${role}" helper` : "helper";
  const chosen = [model && `model "${model}"`, effort && `${isCodex ? "reasoning effort" : "effort"} "${effort}"`].filter(Boolean).join(" and ");
  const ask = chosen ? `start every new ${helper} with ${chosen}` : `choose the model and effort of every new ${helper} yourself again`;
  return `From now on in this chat, ${ask}. Helpers that already exist keep theirs. Don't start or stop anything because of this message.`;
}
