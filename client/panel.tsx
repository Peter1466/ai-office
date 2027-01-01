import { openExternalUrl, type PluginAgentPanelProps, type PluginScreenProps, useRpc, useWorkspaceLayout } from "@getpaseo/plugin/client";
import { HtmlFrame, type HtmlFrameHandle } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getWanted, setWanted, watchWanted } from "./reading";
import { View } from "react-native";
import { answerRpc, askCheckRpc, askCodexRpc, askFixRpc, chooseRpc, decideRpc, dismissRpc, hireRpc, officeRpc, readAnswerRpc, recapRpc, rememberRpc, removeCommandRpc, resumeRpc, setupRpc, showChatRpc, summaryRpc, worktreesRpc } from "../shared/office";
import { Hiring } from "./hiring";
import { page } from "./page";
import { Tuner } from "./tuner";
import type { TuneAsk } from "./tuning";
import { isWindowBehind, watchWindow } from "./web";

// The chat in front in this workspace; while the office itself has the focus, the one before it, and at first the one it was opened from
function useChatInFront(workspaceId: string, openedFrom: string) {
  const focused = useWorkspaceLayout(workspaceId, (state) => {
    const tab = state.tabs.find((one) => one.id === state.focusedTabId);
    return tab?.panelId === "paseo/agent" ? String(tab.params.agentId ?? "") : "";
  });
  const last = useRef(openedFrom);
  if (focused) last.current = focused;
  return last.current;
}

export function OfficePanel({ theme, navigation, workspaceId, params }: PluginAgentPanelProps) {
  return <OfficeView theme={theme} navigation={navigation} agentId={useChatInFront(workspaceId, params.agentId)} />;
}

export function OfficeScreen({ theme, navigation }: PluginScreenProps) {
  return <OfficeView theme={theme} navigation={navigation} />;
}

// An empty session asks for everyone or for one chat, as chosen last; agentId says which chat that is
function OfficeView({ theme, navigation, agentId = "" }: Pick<PluginScreenProps, "theme" | "navigation"> & { agentId?: string }) {
  const frame = useRef<HtmlFrameHandle>(null);
  // A pick holds until another chat comes to the front
  const [picked, setPicked] = useState({ session: "", agentId });
  const session = picked.agentId === agentId ? picked.session : "";
  const [isReady, setIsReady] = useState(false);
  const [isSeen, setIsSeen] = useState(true);
  const [isBehind, setIsBehind] = useState(isWindowBehind);
  const readOffice = useRpc(officeRpc);
  const readSummary = useRpc(summaryRpc);
  const readRecap = useRpc(recapRpc);
  const sendAnswer = useRpc(answerRpc);
  const sendAskCheck = useRpc(askCheckRpc);
  const sendAskCodex = useRpc(askCodexRpc);
  const sendDismiss = useRpc(dismissRpc);
  const sendResume = useRpc(resumeRpc);
  const sendAskFix = useRpc(askFixRpc);
  const sendDecide = useRpc(decideRpc);
  const sendHire = useRpc(hireRpc);
  const sendChoice = useRpc(chooseRpc);
  const sendRemember = useRpc(rememberRpc);
  const sendShow = useRpc(showChatRpc);
  const readSetup = useRpc(setupRpc);
  const readWorktrees = useRpc(worktreesRpc);
  const readRemoveCommand = useRpc(removeCommandRpc);
  const fetchAnswer = useRpc(readAnswerRpc);
  // The pull requests the last recap listed, which the page may open too
  const recapPrs = useRef<{ url: string }[]>([]);
  // The worktrees the page was last given, which is all it may ask about or open from
  const worktrees = useRef<Awaited<ReturnType<typeof readWorktrees>>["rows"]>([]);
  // What is on its way, so one click is never sent twice
  const sending = useRef(new Set<string>());
  // Whose card is open, and what changes the model or effort of that chat
  const [card, setCard] = useState("");
  const tuner = useRef<((ask: TuneAsk) => void) | null>(null);
  const { data, error, refetch, isFetchedAfterMount } = useQuery({
    queryKey: ["office", session, agentId],
    queryFn: () => readOffice({ session, isPanel: true, agentId }),
    // Nothing is read for a view nobody sees, and less while another app is in front
    refetchInterval: !isSeen ? false : isBehind ? 5000 : 1000,
    retry: false,
  });

  // The focus moves in and out of the page's frame first, so the window is asked a moment later
  const checkWindow = () => { setTimeout(() => setIsBehind(isWindowBehind()), 50); };
  useEffect(() => watchWindow(checkWindow), []);
  useEffect(() => { if (isReady) frame.current?.postMessage({ isBehind }); }, [isBehind, isReady]);
  useEffect(() => { if (isReady && isSeen && !isBehind) void refetch(); }, [isBehind, isReady, isSeen, refetch]);

  useEffect(() => {
    if (!isReady) return;
    if (error) frame.current?.postMessage({ error: error.message });
    // A cached reading of an earlier panel would look just read and bring its old view back
    else if (data && isFetchedAfterMount) frame.current?.postMessage({ ...data, canOpen: !!navigation?.openAgent });
  }, [data, error, isFetchedAfterMount, isReady, navigation]);

  // Opened from the pill of a chat: the page is told which answer, once a reading lists it
  const wanted = useSyncExternalStore(watchWanted, getWanted);
  useEffect(() => {
    if (!wanted || !isReady || !isSeen || !data || !isFetchedAfterMount) return;
    if (!data.answers.some((a) => a.person === wanted.person && a.answer.id === wanted.id)) return;
    frame.current?.postMessage({ openAnswer: wanted });
    setWanted(null);
  }, [wanted, data, isReady, isSeen, isFetchedAfterMount]);

  // The page is sandboxed and only asks; everything it asks for is checked here
  const openPr = (url: string) => {
    const isListed = !!data && [...data.prs, ...data.warnings, ...worktrees.current.map((row) => row.pr), ...recapPrs.current].some((item) => item?.url === url);
    if (isListed && url.startsWith("https://github.com/")) void openExternalUrl(url);
  };
  const sendSummary = () => {
    readSummary({ session: data?.selected ?? session }).then(
      ({ text, spent }) => frame.current?.postMessage({ report: { text, spent } }),
      (failure: Error) => frame.current?.postMessage({ report: { error: failure.message } }),
    );
  };

  const sendRecap = () => {
    const view = data?.selected ?? session;
    readRecap({ session: view }).then(
      (recap) => {
        recapPrs.current = recap.chats.flatMap((chat) => chat.did.flatMap((did) => (did.kind === "pr" ? [did] : [])));
        frame.current?.postMessage({ recap: { ...recap, session: view } });
      },
      (failure: Error) => frame.current?.postMessage({ recap: { session: view, error: failure.message } }),
    );
  };

  const sendSetup = () => {
    readSetup({}).then(
      ({ rows }) => frame.current?.postMessage({ setup: { rows } }),
      (failure: Error) => frame.current?.postMessage({ setup: { error: failure.message } }),
    );
  };

  const reply = (key: string, status: string) => frame.current?.postMessage({ answered: { key, status } });
  const deliver = (key: string, call: () => Promise<{ status: string }>) => {
    if (sending.current.has(key)) return;
    sending.current.add(key);
    call()
      .then(({ status }) => { reply(key, status); if (status === "changed") void refetch(); }, () => reply(key, "failed"))
      .finally(() => sending.current.delete(key));
  };
  const openChat = (agentId: string) => {
    const isListed = !!agentId && !!data && [...data.people, ...data.needs, ...data.home, ...data.ready, ...data.answers, ...worktrees.current.flatMap((row) => row.chats)].some((p) => p.agentId === agentId);
    if (!isListed || !navigation?.openAgent) return;
    navigation.openAgent({ agentId });
    // Opening a chat is looking at what it finished
    for (const { id } of data.ready.filter((r) => r.agentId === agentId)) deliver(`dismiss:${id}`, () => sendDismiss({ needId: id }));
  };
  // Only a question in the latest reading, and only in the way that reading allows
  const answer = ({ id, option, text }: { id?: unknown; option?: unknown; text?: unknown }) => {
    if (typeof id !== "string") return;
    const key = `need:${id}`;
    const need = data?.needs.find((n) => n.id === id);
    if (!need) return reply(key, data ? "gone" : "failed");
    if (need.answer === "options" && typeof option === "number" && Number.isInteger(option) && option >= 0 && option < need.options.length)
      return deliver(key, () => sendAnswer({ needId: id, option }));
    if (need.answer === "text" && typeof text === "string" && text.trim() && text.length <= 2000)
      return deliver(key, () => sendAnswer({ needId: id, text }));
    reply(key, "refused");
  };
  // Only ids, the seal and the choice go on, and only for the command as it was last read
  const decide = ({ id, seal, decision, isConfirmed }: { id?: unknown; seal?: unknown; decision?: unknown; isConfirmed?: unknown }) => {
    if (typeof id !== "string" || typeof seal !== "string" || typeof isConfirmed !== "boolean" || (decision !== "allow" && decision !== "deny")) return;
    const key = `decide:${id}:${seal}`;
    const need = data?.needs.find((n) => n.id === id);
    if (error || !data) return reply(key, "failed");
    if (!need) return reply(key, "gone");
    if (need.answer !== "decide" || !need.permission) return reply(key, "refused");
    if (need.permission.seal !== seal) {
      void refetch();
      return reply(key, "changed");
    }
    deliver(key, () => sendDecide({ needId: id, seal, decision, isConfirmed }));
  };
  const askCheck = (person: string) => {
    const key = `check:${person}`;
    const found = data?.people.find((p) => p.id === person);
    if (!found) return reply(key, data ? "gone" : "failed");
    if (!found.canAskCheck) return reply(key, found.status === "idle" ? "refused" : "busy");
    deliver(key, () => sendAskCheck({ person }));
  };
  // Only for a helper whose lead can be told, and never text or a role from the page
  const hire = ({ person, model, effort }: { person?: unknown; model?: unknown; effort?: unknown }) => {
    if (typeof person !== "string" || typeof model !== "string" || typeof effort !== "string") return;
    const key = `hire:${person}`;
    const found = data?.people.find((p) => p.id === person);
    if (error || !found) return reply(key, data && !error ? "gone" : "failed");
    if (found.hire?.state !== "ready") return reply(key, "refused");
    deliver(key, () => sendHire({ person, model, effort }));
  };
  const askCodex = (person: string) => {
    const key = `codex:${person}`;
    const found = data?.people.find((p) => p.id === person);
    if (error || !found) return reply(key, data && !error ? "gone" : "failed");
    if (!found.canAskCodex) return reply(key, found.status === "idle" ? "refused" : "busy");
    deliver(key, () => sendAskCodex({ person }));
  };

  // Only a stop the latest reading says can be told to go on
  const resume = (needId: string) => {
    const key = `resume:${needId}`;
    const found = data?.needs.find((n) => n.id === needId);
    if (error || !found) return reply(key, data && !error ? "gone" : "failed");
    if (found.resume?.state !== "ready") return reply(key, "refused");
    deliver(key, () => sendResume({ needId }));
  };

  const askFix = (url: string) => {
    const key = `fix:${url}`;
    const found = data?.prs.find((pr) => pr.url === url);
    if (!found) return reply(key, data ? "gone" : "failed");
    if (!found.fix || found.isChatClosed) return reply(key, "refused");
    deliver(key, () => sendAskFix({ url }));
  };

  const choose = ({ name, isOn }: { name?: unknown; isOn?: unknown }) => {
    if (typeof name !== "string" || typeof isOn !== "boolean") return;
    const key = `choice:${name}`;
    if (!data) return reply(key, "failed");
    if (!data.choices.canChange || !Object.hasOwn(data.choices.on, name)) return reply(key, "refused");
    deliver(key, () => sendChoice({ name, isOn }));
  };

  // Only a chat the latest reading lists, and no more chats than it says go along
  const showChat = ({ id, isOn }: { id?: unknown; isOn?: unknown }) => {
    if (typeof id !== "string" || typeof isOn !== "boolean") return;
    const key = `show:${id}`;
    const row = data?.shows.find((s) => s.id === id);
    if (error || !row) return reply(key, data && !error ? "gone" : "failed");
    if (!row.canChange || !data?.choices.canChange) return reply(key, "refused");
    deliver(key, () => sendShow({ id, isOn, others: row.others }));
  };

  const sendWorktrees = (isFresh: boolean) => {
    const key = `worktrees:${isFresh}`;
    if (sending.current.has(key)) return;
    sending.current.add(key);
    readWorktrees({ isFresh })
      .then(
        (reading) => { worktrees.current = reading.rows; frame.current?.postMessage({ worktrees: reading }); },
        (failure: Error) => frame.current?.postMessage({ worktrees: { error: failure.message } }),
      )
      .finally(() => sending.current.delete(key));
  };
  // Only for a listed worktree that offers it; the command is shown and copied by the page, never run
  const sendRemoveCommand = (id: string) => {
    const reply = (status: string, command = "") => frame.current?.postMessage({ command: { id, status, command } });
    const key = `remove:${id}`;
    if (!worktrees.current.some((row) => row.id === id && row.remove === "copy")) return reply("failed");
    if (sending.current.has(key)) return;
    sending.current.add(key);
    readRemoveCommand({ id })
      .then(({ status, command }) => reply(status, command), () => reply("failed"))
      .finally(() => sending.current.delete(key));
  };

  // Only an answer the latest reading lists for that person; its text goes to the page and nowhere else
  const readAnswer = ({ person, id }: { person?: unknown; id?: unknown }) => {
    if (typeof person !== "string" || typeof id !== "string") return;
    const empty = { at: 0, isCut: false, intro: [], sections: [] };
    const reply = (read: { status: "ready" | "gone" | "failed" }) => frame.current?.postMessage({ read: { ...empty, ...read, person, id } });
    const isListed = !!data?.answers.some((a) => a.person === person && a.answer.id === id);
    if (!isListed) return reply({ status: data ? "gone" : "failed" });
    const key = `read:${person}:${id}`;
    if (sending.current.has(key)) return;
    sending.current.add(key);
    fetchAnswer({ person, id })
      .then(reply, () => reply({ status: "failed" }))
      .finally(() => sending.current.delete(key));
  };

  // Only the three things the office can keep; a failed save costs nothing but the next opening
  const remember = ({ session, isList, isFolded }: { session?: unknown; isList?: unknown; isFolded?: unknown }) => {
    const chosen = { ...(typeof session === "string" && session.length <= 200 && { session }), ...(typeof isList === "boolean" && { isList }), ...(typeof isFolded === "boolean" && { isFolded }) };
    if (Object.keys(chosen).length) void sendRemember(chosen).catch(() => {});
  };

  const dismiss = (id: string) => {
    const key = `dismiss:${id}`;
    const need = data?.needs.find((n) => n.id === id);
    const isReady = !!data?.ready.some((r) => r.id === id);
    if (!need && !isReady) return reply(key, data ? "gone" : "failed");
    if (need && !need.canDismiss) return reply(key, "refused");
    deliver(key, () => sendDismiss({ needId: id }));
  };

  const post = (message: Parameters<HtmlFrameHandle["postMessage"]>[0]) => frame.current?.postMessage(message);
  // Helpers carry the chat of their lead, whose settings are not theirs
  const tuned = data?.people.find((p) => p.id === card && p.lead && p.agentId);
  const hired = data?.people.find((p) => p.id === card && p.hire?.state === "ready" && p.agentId);
  const tune = ({ person, kind, id, turn }: { person?: unknown; kind?: unknown; id?: unknown; turn?: unknown }) => {
    if (typeof person !== "string" || typeof id !== "string" || typeof turn !== "number" || (kind !== "model" && kind !== "effort")) return;
    if (error || !tuned || tuned.id !== person || !tuner.current) return post({ tuned: { person, kind, turn, status: "failed" } });
    tuner.current({ kind, id, turn });
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
      <HtmlFrame
        ref={frame}
        html={page}
        fill
        autoHeight={false}
        onMessage={(message) => {
          if (typeof message !== "object" || message === null) return;
          // A page that starts anew has no card open
          if ("ready" in message) { setIsReady(true); setCard(""); }
          if ("isSeen" in message) setIsSeen(message.isSeen === true);
          if ("isFocused" in message) checkWindow();
          if ("session" in message && typeof message.session === "string") setPicked({ session: message.session, agentId });
          if ("open" in message && typeof message.open === "string") openChat(message.open);
          if ("url" in message && typeof message.url === "string") openPr(message.url);
          if ("summary" in message) sendSummary();
          if ("recap" in message) sendRecap();
          if ("setup" in message) sendSetup();
          if ("readWorktrees" in message && typeof message.readWorktrees === "boolean") sendWorktrees(message.readWorktrees);
          if ("removeCommand" in message && typeof message.removeCommand === "string") sendRemoveCommand(message.removeCommand);
          if ("answer" in message && typeof message.answer === "object" && message.answer !== null) answer(message.answer);
          if ("readAnswer" in message && typeof message.readAnswer === "object" && message.readAnswer !== null) readAnswer(message.readAnswer);
          if ("decide" in message && typeof message.decide === "object" && message.decide !== null) decide(message.decide);
          if ("askCheck" in message && typeof message.askCheck === "string") askCheck(message.askCheck);
          if ("askFix" in message && typeof message.askFix === "string") askFix(message.askFix);
          if ("askCodex" in message && typeof message.askCodex === "string") askCodex(message.askCodex);
          if ("resume" in message && typeof message.resume === "string") resume(message.resume);
          if ("choose" in message && typeof message.choose === "object" && message.choose !== null) choose(message.choose);
          if ("showChat" in message && typeof message.showChat === "object" && message.showChat !== null) showChat(message.showChat);
          if ("remember" in message && typeof message.remember === "object" && message.remember !== null) remember(message.remember);
          if ("card" in message && typeof message.card === "string") setCard(message.card);
          if ("hire" in message && typeof message.hire === "object" && message.hire !== null) hire(message.hire);
          if ("tune" in message && typeof message.tune === "object" && message.tune !== null) tune(message.tune);
          if ("dismiss" in message && typeof message.dismiss === "string") dismiss(message.dismiss);
        }}
      />
      {hired && <Hiring key={`${hired.id} ${hired.agentId}`} person={hired.id} agentId={hired.agentId} isCodex={hired.tool === "codex"} post={post} />}
      {tuned && <Tuner key={`${tuned.id} ${tuned.agentId}`} person={tuned.id} agentId={tuned.agentId} handle={tuner} post={post} />}
    </View>
  );
}
