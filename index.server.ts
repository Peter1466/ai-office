import type { PluginServerContext } from "@getpaseo/plugin/server";
import { answer, askCheck, askFix, dismiss } from "./server/answer";
import { noteWatched } from "./server/github";
import { setAlerts, stopNotify, syncNotify } from "./server/notify";
import { countNeeds, officeState, officeSummary, sessionOfAgent } from "./server/office";
import { watchPaseo } from "./server/roster";
import { addWorkflow } from "./server/workflow";
import { answerRpc, askCheckRpc, askFixRpc, countRpc, dismissRpc, officeRpc, setAlertsRpc, summaryRpc } from "./shared/office";

export default function contribute(server: PluginServerContext) {
  server.handle(officeRpc, async ({ agentId, session, isPanel }, { paseo }) => {
    watchPaseo(paseo);
    if (isPanel) noteWatched();
    // Picks up the notify setting without a reload
    syncNotify(server.notifications);
    return officeState(session || sessionOfAgent(agentId) || "all");
  });
  server.handle(countRpc, async (_, { paseo }) => {
    watchPaseo(paseo);
    syncNotify(server.notifications);
    return countNeeds();
  });
  server.handle(answerRpc, async (input, { paseo }) => answer(input, paseo));
  server.handle(askCheckRpc, async (input, { paseo }) => askCheck(input, paseo));
  server.handle(askFixRpc, async (input, { paseo }) => askFix(input, paseo));
  server.handle(setAlertsRpc, async (input) => setAlerts(input, server.notifications));
  server.handle(dismissRpc, async (input) => dismiss(input));
  server.handle(summaryRpc, async ({ session }) => officeSummary(session));
  // Saved with the new chat, so chats that are already open are left alone
  server.addHook("agent.create.before", async ({ request }) => ({ ...request, config: addWorkflow(request.config) }));
  // A handle for asking about approvals even when nobody has opened the office yet
  server.addHook("agent.turn.before", async (_, { paseo }) => watchPaseo(paseo));
  syncNotify(server.notifications);
  return () => stopNotify();
}
