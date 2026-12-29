import { type PluginClientContext, type PluginComposerPillItemProps, useRpc } from "@getpaseo/plugin/client";
import { ComposerPill } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState } from "react";
import { OfficePanel } from "./client/panel";
import { officeRpc } from "./shared/office";

export default function contribute(client: PluginClientContext) {
  function OfficePill({ workspaceId, agentId }: PluginComposerPillItemProps) {
    const readOffice = useRpc(officeRpc);
    const latest = useRef(readOffice);
    latest.current = readOffice;
    const [needs, setNeeds] = useState(0);
    useEffect(() => {
      let isGone = false;
      const count = () => {
        latest.current({ agentId, session: "all" }).then(
          (office) => { if (!isGone) setNeeds(office.needs.filter((need) => !need.isOther && !need.isOld).length); },
          () => { if (!isGone) setNeeds(0); },
        );
      };
      count();
      const timer = setInterval(count, 10000);
      return () => { isGone = true; clearInterval(timer); };
    }, [agentId]);
    return (
      <ComposerPill
        icon="Building2"
        label={needs ? `Office · ${needs} ${needs > 1 ? "need" : "needs"} you` : "Office"}
        onPress={() => {
          client
            .workspaceLayout(workspaceId)
            .open({ panelId: "office", params: { agentId } }, { placement: { type: "beside" } });
        }}
      />
    );
  }

  client.addAgentPanel({
    id: "office",
    title: "AI Office",
    icon: "Building2",
    locations: ["workspace", "explorer"],
    Component: OfficePanel,
  });
  client.addComposerPillItem({ id: "office", title: "AI Office", Component: OfficePill });
  return () => {};
}
