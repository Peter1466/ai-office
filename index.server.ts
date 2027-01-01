import type { PluginServerContext } from "@getpaseo/plugin/server";
import { hire } from "./server/hire";
import { answer, askCheck, askCodex, askFix, decide, dismiss } from "./server/answer";
import { noteWatched } from "./server/github";
import { choose, stopNotify, syncNotify } from "./server/notify";
import { countNeeds, officeState, officeSummary, readAnswer } from "./server/office";
import { readRecap } from "./server/recap";
import { readSpent } from "./server/spent";
import { rememberView } from "./server/keep";
import { resume } from "./server/resume";
import { watchPaseo } from "./server/roster";
import { readSetup } from "./server/setup";
import { showChat } from "./server/shows";
import { addWorkflow } from "./server/workflow";
import { checkArchive, readRemoveCommand, readWorktrees } from "./server/worktrees";
import { answerRpc, askCheckRpc, askCodexRpc, askFixRpc, chooseRpc, countRpc, decideRpc, dismissRpc, hireRpc, officeRpc, readAnswerRpc, recapRpc, rememberRpc, removeCommandRpc, resumeRpc, setupRpc, showChatRpc, summaryRpc, worktreesRpc } from "./shared/office";

export default function contribute(server: PluginServerContext) {
  server.handle(officeRpc, async ({ session, isPanel, agentId }, { paseo }) => {
    watchPaseo(paseo);
    if (isPanel) noteWatched();
    // Picks up the notify setting without a reload
    syncNotify(server.notifications);
    return officeState(session, agentId);
  });
  server.handle(countRpc, async (_, { paseo }) => {
    watchPaseo(paseo);
    syncNotify(server.notifications);
    return countNeeds();
  });
  server.handle(answerRpc, async (input, { paseo }) => answer(input, paseo));
  server.handle(decideRpc, async (input, { paseo }) => decide(input, paseo));
  server.handle(hireRpc, async (input, { paseo }) => hire(input, paseo));
  server.handle(askCheckRpc, async (input, { paseo }) => askCheck(input, paseo));
  server.handle(askCodexRpc, async (input, { paseo }) => askCodex(input, paseo));
  server.handle(resumeRpc, async (input, { paseo }) => resume(input, paseo));
  server.handle(askFixRpc, async (input, { paseo }) => askFix(input, paseo));
  server.handle(chooseRpc, async (input) => choose(input, server.notifications));
  server.handle(showChatRpc, async (input, { paseo }) => {
    watchPaseo(paseo);
    return showChat(input);
  });
  server.handle(dismissRpc, async (input) => dismiss(input));
  server.handle(summaryRpc, async ({ session }) => ({ ...officeSummary(session), spent: await readSpent().catch((error: any) => (console.warn(`AI Office: tokens could not be counted. ${error?.code || error?.name}`), null)) }));
  server.handle(recapRpc, async ({ session }, { paseo }) => {
    watchPaseo(paseo);
    return readRecap(session);
  });
  server.handle(readAnswerRpc, async (input) => readAnswer(input));
  server.handle(rememberRpc, async (input) => rememberView(input));
  server.handle(setupRpc, async (_, { paseo }) => readSetup(paseo));
  server.handle(worktreesRpc, async ({ isFresh }, { paseo }) => readWorktrees(paseo, isFresh));
  server.handle(removeCommandRpc, async ({ id }, { paseo }) => readRemoveCommand(id, paseo));
  // Saved with the new chat, so chats that are already open are left alone
  server.addHook("agent.create.before", async ({ request }) => ({ ...request, config: addWorkflow(request.config) }));
  // A handle for asking about approvals even when nobody has opened the office yet
  server.addHook("agent.turn.before", async (_, { paseo }) => watchPaseo(paseo));
  // Read again for each archive, and only to warn
  server.addHook("workspace.archive.before", async ({ workspace }, { paseo }) => checkArchive(workspace, paseo));
  syncNotify(server.notifications);
  return () => stopNotify();
}
