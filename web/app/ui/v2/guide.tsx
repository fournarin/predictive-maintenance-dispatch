"use client";

import { Info } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

function subscribe(changed: () => void): () => void {
  window.addEventListener("storage", changed);
  return () => window.removeEventListener("storage", changed);
}

/**
 * A first visit's three lines (ADR-145 item 6): what the screen is for, what
 * matters most, what to press first. Dismissed once per screen in this browser;
 * nothing is stored on the server. Drawn only after the browser has said it was
 * never dismissed, so a returning user never sees it flash.
 */
export function FirstVisit({ screen, title, lines }: { screen: string; title: string; lines: string[] }) {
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
  const shown = !seen && !dismissed;
  if (!shown) return null;
  return (
    <section className="callout guide" aria-label={title}>
      <Info size={20} aria-hidden />
      <div>
        <h2>{title}</h2>
        <ol>
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
        <button
          type="button"
          className="guide-ok"
          onClick={() => {
            try {
              window.localStorage.setItem(key, "seen");
            } catch {
              // a browser that refuses storage shows the guide again next time
            }
            setDismissed(true);
          }}
        >
          เข้าใจแล้ว ไม่ต้องแสดงอีก
        </button>
      </div>
    </section>
  );
}
