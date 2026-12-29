import type { PluginServerContext } from "@getpaseo/plugin/server";
import { officeState, officeSummary, sessionOfAgent } from "./server/office";
import { officeRpc, summaryRpc } from "./shared/office";

export default function contribute(server: PluginServerContext) {
  server.handle(officeRpc, async ({ agentId, session }) =>
    officeState(session || sessionOfAgent(agentId) || "all"),
  );
  server.handle(summaryRpc, async ({ session }) => officeSummary(session));
  return () => {};
}
