import { type PluginClientContext, type PluginComposerPillItemProps, type PluginSidebarItemProps, useRpc } from "@getpaseo/plugin/client";
import { ComposerPill, SidebarRow } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { Text } from "react-native";
import { OfficePanel, OfficeScreen } from "./client/panel";
import { countRpc } from "./shared/office";

const needsLabel = (needs: number) => `${needs} ${needs > 1 ? "need" : "needs"} you`;

const UNREAD = "The office can't be read";

// One query for the sidebar row and the pill, so the count is asked for once
function useNeeds() {
  const readCount = useRpc(countRpc);
  const { data, error } = useQuery({ queryKey: ["office-count"], queryFn: () => readCount({}), refetchInterval: 10000, retry: false });
  // No answer yet is not a failure, and a failure is never shown as nothing
  return { needs: data?.needs ?? 0, isUnread: !!error };
}

function OfficeRow({ theme, currentScreen, openScreen }: PluginSidebarItemProps) {
  const { needs, isUnread } = useNeeds();
  const count = isUnread ? "?" : needs;
  return (
    <SidebarRow
      icon="Building2"
      active={currentScreen?.screenId === "office"}
      onPress={() => openScreen({ screenId: "office" })}
      trailing={count ? <Text accessibilityLabel={isUnread ? UNREAD : needsLabel(needs)} style={{ color: theme.colors.statusWarning, fontWeight: "700" }}>{count}</Text> : null}
    />
  );
}

export default function contribute(client: PluginClientContext) {
  function OfficePill({ workspaceId, agentId }: PluginComposerPillItemProps) {
    const { needs, isUnread } = useNeeds();
    return (
      <ComposerPill
        icon="Building2"
        label={isUnread ? "Office · ?" : needs ? `Office · ${needsLabel(needs)}` : "Office"}
        title={isUnread ? UNREAD : undefined}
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
  // An app without screens keeps the panel and the pill
  if (typeof client.addScreen === "function") {
    client.addScreen({ id: "office", title: "AI Office", Component: OfficeScreen });
    if (SidebarRow && typeof client.addSidebarHeaderItem === "function")
      client.addSidebarHeaderItem({ id: "office", title: "AI Office", Component: OfficeRow });
    if (typeof client.addCommandCenterItem === "function")
      client.addCommandCenterItem({
        id: "open",
        title: "Open AI Office",
        icon: "Building2",
        context: "global",
        onSelect: ({ openScreen }) => openScreen({ screenId: "office" }),
      });
  }
  return () => {};
}
