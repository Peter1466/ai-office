import { openExternalUrl, type PluginAgentPanelProps, useRpc } from "@getpaseo/plugin/client";
import { HtmlFrame, type HtmlFrameHandle } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { officeRpc, summaryRpc } from "../shared/office";
import { page } from "./page";

export function OfficePanel({ params, theme, navigation }: PluginAgentPanelProps) {
  const frame = useRef<HtmlFrameHandle>(null);
  const [session, setSession] = useState("");
  const [isReady, setIsReady] = useState(false);
  const readOffice = useRpc(officeRpc);
  const readSummary = useRpc(summaryRpc);
  const { data, error } = useQuery({
    queryKey: ["office", params.agentId, session],
    queryFn: () => readOffice({ agentId: params.agentId, session }),
    refetchInterval: 1000,
    retry: false,
  });

  useEffect(() => {
    if (!isReady) return;
    if (error) frame.current?.postMessage({ error: error.message });
    else if (data) frame.current?.postMessage({ ...data, canOpen: !!navigation?.openAgent });
  }, [data, error, isReady, navigation]);

  // The page is sandboxed and only asks; everything it asks for is checked here
  const openChat = (agentId: string) => {
    const isListed = !!agentId && !!data && [...data.people, ...data.needs].some((p) => p.agentId === agentId);
    if (isListed) navigation?.openAgent({ agentId });
  };
  const openPr = (url: string) => {
    const isListed = !!data && [...data.prs, ...data.warnings].some((item) => item.url === url);
    if (isListed && url.startsWith("https://github.com/")) void openExternalUrl(url);
  };
  const sendSummary = () => {
    readSummary({ session: data?.selected ?? session }).then(
      ({ text }) => frame.current?.postMessage({ report: { text } }),
      (failure: Error) => frame.current?.postMessage({ report: { error: failure.message } }),
    );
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
          if ("ready" in message) setIsReady(true);
          if ("session" in message && typeof message.session === "string") setSession(message.session);
          if ("open" in message && typeof message.open === "string") openChat(message.open);
          if ("url" in message && typeof message.url === "string") openPr(message.url);
          if ("summary" in message) sendSummary();
        }}
      />
    </View>
  );
}
