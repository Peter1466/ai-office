import type { PluginServerContext } from "@getpaseo/plugin/server";
import { officeState, officeSummary, sessionOfAgent } from "./server/office";
import { addWorkflow } from "./server/workflow";
import { officeRpc, summaryRpc } from "./shared/office";

export default function contribute(server: PluginServerContext) {
  server.handle(officeRpc, async ({ agentId, session }) =>
    officeState(session || sessionOfAgent(agentId) || "all"),
  );
  server.handle(summaryRpc, async ({ session }) => officeSummary(session));
  // Saved with the new chat, so chats that are already open are left alone
  server.addHook("agent.create.before", async ({ request }) => ({ ...request, config: addWorkflow(request.config) }));
  return () => {};
}
