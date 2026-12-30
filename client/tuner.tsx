import { useComposers, usePaseo } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { type RefObject, useEffect } from "react";
import { type TuneAsk, buildTuning, isOffered, readReason } from "./tuning";

type Status = "done" | "failed" | "refused";
type Message = { tuning: { person: string; offer: ReturnType<typeof buildTuning> } } | { tuned: TunedResult };
type TunedResult = { person: string; kind: TuneAsk["kind"]; turn: number; status: Status; reason?: string };

// The chat's own settings, and the models its provider lists
export function useListed(agentId: string) {
  const paseo = usePaseo();
  const [composer] = useComposers({ agentId });
  const provider = composer?.agent.provider ?? "";
  const { data: listed } = useQuery({
    queryKey: ["office-models", provider],
    queryFn: async () => (await paseo.providers.listModels(provider)).models ?? [],
    enabled: !!provider,
    staleTime: 60_000,
    retry: false,
  });
  return { composer, listed };
}

// Mounted while the card of a chat is open: tells the page what can be chosen, and applies a choice to that chat only
export function Tuner({ person, agentId, handle, post }: { person: string; agentId: string; handle: RefObject<((ask: TuneAsk) => void) | null>; post: (message: Message) => void }) {
  const { composer, listed } = useListed(agentId);
  const offer = composer && listed ? buildTuning(composer.agent, listed) : null;
  const shown = JSON.stringify(offer);
  useEffect(() => post({ tuning: { person, offer } }), [person, shown]);

  const change = async ({ kind, id, turn }: TuneAsk) => {
    const reply = (status: Status, reason = "") => post({ tuned: { person, kind, turn, status, reason } });
    if (!composer || !isOffered(offer, kind, id)) return reply("refused");
    try {
      await (kind === "model" ? composer.setModel(id) : composer.setThinking(id));
      reply("done");
    } catch (failure) {
      reply("failed", readReason(failure));
    }
  };
  useEffect(() => {
    handle.current = change;
    return () => { if (handle.current === change) handle.current = null; };
  });
  return null;
}
