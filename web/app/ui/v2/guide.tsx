"use client";

import { X } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

function subscribe(changed: () => void): () => void {
  window.addEventListener("storage", changed);
  return () => window.removeEventListener("storage", changed);
}

/**
 * A first visit's one line: how this screen works, in the words of the person
 * standing in front of it. It was a numbered card that took the first third of
 * a phone and pushed the job itself off the screen (ADR-157). Dismissed once per
 * screen in this browser; nothing is stored on the server. Drawn only after the
 * browser has said it was never dismissed, so a returning user never sees it flash.
 */
export function FirstVisit({ screen, children }: { screen: string; children: string }) {
  const key = `pdm.guide.${screen}`;
  const seen = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(key) !== null;
      } catch {
        return false;
      }
    },
    // On the server nothing is known, so nothing is drawn until the browser says.
    () => true,
  );
  const [dismissed, setDismissed] = useState(false);
  if (seen || dismissed) return null;
  return (
    <p className="guide" role="note">
      <span>{children}</span>
      <button
        type="button"
        className="guide-ok"
        aria-label="เข้าใจแล้ว ไม่ต้องแสดงอีก"
        onClick={() => {
          try {
            window.localStorage.setItem(key, "seen");
          } catch {
            // a browser that refuses storage shows the line again next time
          }
          setDismissed(true);
        }}
      >
        <X size={18} aria-hidden="true" />
      </button>
    </p>
  );
}
