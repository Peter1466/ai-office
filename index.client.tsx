import { type PluginClientContext, type PluginComposerPillItemProps, type PluginSidebarItemProps, useRpc } from "@getpaseo/plugin/client";
import { ComposerPill, SidebarRow } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { Text } from "react-native";
import { OfficePanel, OfficeScreen } from "./client/panel";
import { setWanted } from "./client/reading";
import { countRpc } from "./shared/office";

const needsLabel = (needs: number) => `${needs} ${needs > 1 ? "need" : "needs"} you`;

const elsewhereLabel = (needs: number, others: number) =>
  needs ? `${needsLabel(needs)}, ${others} more in other chats` : `${others} ${others > 1 ? "wait" : "waits"} in other chats`;

const UNREAD = "The office can't be read";

// One query for the sidebar row and the pill, so the count is asked for once
function useNeeds() {
  const readCount = useRpc(countRpc);
  const { data, error } = useQuery({ queryKey: ["office-count"], queryFn: () => readCount({}), refetchInterval: 10000, retry: false });
  // No answer yet is not a failure, and a failure is never shown as nothing
  return { needs: data?.needs ?? 0, others: data?.others ?? 0, answers: data?.answers ?? [], isUnread: !!error };
}

function OfficeRow({ theme, currentScreen, openScreen }: PluginSidebarItemProps) {
  const { needs, others, isUnread } = useNeeds();
  const count = isUnread ? "?" : needs;
  const more = isUnread ? 0 : others;
  const label = isUnread ? UNREAD : more ? elsewhereLabel(needs, more) : needsLabel(needs);
  return (
    <SidebarRow
      icon="Building2"
      active={currentScreen?.screenId === "office"}
      onPress={() => openScreen({ screenId: "office" })}
      trailing={
        count || more ? (
          <Text accessibilityLabel={label} style={{ color: theme.colors.statusWarning, fontWeight: "700" }}>
            {count || null}
            {more ? <Text style={{ color: theme.colors.foregroundMuted }}>{`${count ? " " : ""}+${more}`}</Text> : null}
          </Text>
        ) : null
      }
    />
  );
}

export default function contribute(client: PluginClientContext) {
  function OfficePill({ workspaceId, agentId }: PluginComposerPillItemProps) {
    const { needs, others, isUnread } = useNeeds();
    const waiting = needs ? needsLabel(needs) : others ? `${others} in other chats` : "";
    return (
      <ComposerPill
        icon="Building2"
        label={isUnread ? "Office · ?" : waiting ? `Office · ${waiting}` : "Office"}
        title={isUnread ? UNREAD : undefined}
        onPress={() => {
          client
            .workspaceLayout(workspaceId)
            .open({ panelId: "office", params: { agentId } }, { placement: { type: "beside" } });
        }}
      />
    );
  }

  // Only over a chat with a long answer, right where it was asked for
  function ReadPill({ workspaceId, agentId }: PluginComposerPillItemProps) {
    const found = useNeeds().answers.find((a) => a.agentId === agentId);
    if (!found) return null;
    return (
      <ComposerPill
        icon="BookOpen"
        label="Read"
        title="Read the last long answer in the office"
        onPress={() => {
          setWanted({ person: found.person, id: found.id });
          client.workspaceLayout(workspaceId).open({ panelId: "office", params: { agentId } }, { placement: { type: "beside" } });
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
  client.addComposerPillItem({ id: "read", title: "Read the last long answer", Component: ReadPill });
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
