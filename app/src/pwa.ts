import { toast } from "sonner";
import { registerSW } from "virtual:pwa-register";

/**
 * Registers the service worker of the browser build, which caches the app
 * (the WebAssembly modules included) so that it starts offline and can be
 * installed as a PWA, e.g. with "Add to Home Screen" on iOS and iPadOS. When
 * a new version has been downloaded, a toast offers to reload into it; until
 * then the running version keeps being served, so a search in progress is
 * never cut off by an update.
 */
export function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return;
  const updateSW = registerSW({
    onNeedRefresh() {
      toast("A new version of quintet-ai is available.", {
        duration: Number.POSITIVE_INFINITY,
        action: { label: "Reload", onClick: () => void updateSW(true) },
      });
    },
  });
}
