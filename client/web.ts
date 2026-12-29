import { Platform } from "react-native";

// Only a browser window can be behind another app; a phone stops a hidden app by itself
const web = Platform.OS === "web"
  ? (globalThis as unknown as { document: { hasFocus(): boolean }; addEventListener(type: string, run: () => void): void; removeEventListener(type: string, run: () => void): void })
  : null;

// True while another app is in front of Paseo, whichever part of the window has the focus
export const isWindowBehind = () => !!web && !web.document.hasFocus();

export function watchWindow(check: () => void) {
  for (const type of ["focus", "blur"]) web?.addEventListener(type, check);
  return () => { for (const type of ["focus", "blur"]) web?.removeEventListener(type, check); };
}
