// What the card of a helper offers for the next one of its role, from the models Paseo lists for the lead's chat.
import { useEffect } from "react";
import { CLAUDE_EFFORTS, CLAUDE_MODELS, nameEffort } from "../shared/hiring";
import { useListed } from "./tuner";

type Listed = { id: string; label: string; isSelectable?: boolean; legacy?: boolean; thinkingOptions?: { id: string; label?: string }[] };
type Effort = { id: string; label: string };

// "claude-opus-5-6" reads 506 and "claude-opus-6" 600; a date or a "[1m]" is no part of it
function readVersion(id: string) {
  const [major = 0, minor = 0] = (id.replace(/\[.*$/, "").match(/(?<!\d)\d{1,2}(?!\d)/g) ?? []).map(Number);
  return major * 100 + minor;
}
// Claude takes a family name only, so each family is offered once, as its newest version and in Paseo's order
function pickFamilies(listed: readonly Listed[]) {
  return CLAUDE_MODELS.flatMap((family) => {
    const [newest] = listed.filter((m) => m.id.includes(family)).sort((a, b) => readVersion(b.id) - readVersion(a.id) || a.id.length - b.id.length);
    return newest ? [{ ...newest, id: family, at: listed.indexOf(newest) }] : [];
  }).sort((a, b) => a.at - b.at);
}

function listEfforts(models: readonly Listed[], isCodex: boolean) {
  const found = new Map<string, Effort>();
  for (const e of models.flatMap((m) => m.thinkingOptions ?? [])) if (isCodex || CLAUDE_EFFORTS.includes(e.id)) found.set(e.id, { id: e.id, label: nameEffort(e) });
  const all = [...found.values()];
  return isCodex ? all : all.sort((a, b) => CLAUDE_EFFORTS.indexOf(a.id) - CLAUDE_EFFORTS.indexOf(b.id));
}

export function buildHiring(listed: readonly Listed[], isCodex: boolean) {
  const current = listed.filter((m) => m.isSelectable !== false && !m.legacy);
  const offered = isCodex ? current : pickFamilies(current);
  if (!offered.length) return null;
  return { models: offered.map((m) => ({ id: m.id, label: m.label, efforts: listEfforts([m], isCodex) })), efforts: listEfforts(offered, isCodex) };
}

// Mounted while the card of a helper is open: tells the page what can be asked for
export function Hiring({ person, agentId, isCodex, post }: { person: string; agentId: string; isCodex: boolean; post: (message: { tuning: { person: string; hire: ReturnType<typeof buildHiring> } }) => void }) {
  const { listed } = useListed(agentId);
  const offer = listed ? buildHiring(listed, isCodex) : null;
  const shown = JSON.stringify(offer);
  useEffect(() => post({ tuning: { person, hire: offer } }), [person, shown]);
  return null;
}
