// What the card offers for the model and effort of one chat, from what Paseo holds and lists; nothing here is written by hand
export type TuneKind = "model" | "effort";
// turn: the click it came from, which goes back with the result
export type TuneAsk = { kind: TuneKind; id: string; turn: number };
type Effort = { id: string; label?: string };
type Model = { id: string; label: string; aliases?: string[]; isSelectable?: boolean; legacy?: boolean; thinkingOptions?: Effort[] };

const REASON_SIZE = 200;

// The way Paseo writes them: "Extra high", and otherwise only the first letter large
function nameEffort({ id, label }: Effort) {
  const words = (label ?? id).trim().replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").toLowerCase();
  return /^(xhigh|extra ?high)$/.test(words) ? "Extra high" : words.charAt(0).toUpperCase() + words.slice(1);
}

export function buildTuning(agent: { model: string | null; thinking: string | null }, listed: readonly Model[]) {
  const offered = listed.filter((m) => m.isSelectable !== false);
  if (!agent.model || !offered.length) return null;
  const now = offered.find((m) => m.id === agent.model) ?? offered.find((m) => m.aliases?.includes(agent.model!));
  const models = offered.map((m) => ({ id: m.id, label: m.label, isOld: !!m.legacy }));
  // A model Paseo no longer lists is still what the chat runs on
  if (!now) models.unshift({ id: agent.model, label: agent.model, isOld: false });
  const efforts = (agent.thinking && now?.thinkingOptions || []).map((e) => ({ id: e.id, label: nameEffort(e) }));
  const effort = agent.thinking ?? "", isUnfit = !!efforts.length && !!effort && !efforts.some((e) => e.id === effort);
  // Paseo keeps an effort the new model does not offer, and shows it too
  if (isUnfit) efforts.push({ id: effort, label: nameEffort({ id: effort }) });
  return { model: now?.id ?? agent.model, models, effort, efforts, isUnfit };
}

export const isOffered = (tuning: ReturnType<typeof buildTuning>, kind: TuneKind, id: string) =>
  !!tuning && (kind === "model" ? tuning.models : tuning.efforts).some((one) => one.id === id);

// One short line of the provider's own words
export const readReason = (failure: unknown) =>
  (failure instanceof Error ? failure.message : "").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, " ").trim().slice(0, REASON_SIZE);
