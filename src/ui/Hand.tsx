import { useMemo } from "react";
import { renderSVG } from "uqr";
import type { Words } from "./words";

export function Code({ href, label }: { href: string; label: string }) {
  const code = useMemo(() => renderSVG(href, { border: 1, whiteColor: "transparent", blackColor: "#0a0b0d" }), [href]);
  return <a className="code" href={href} target="_blank" rel="noopener" aria-label={label} dangerouslySetInnerHTML={{ __html: code }} />;
}

/** The way to hand the job over: a link for this screen, a code for the technician's phone. */
export function Hand({ href, who, t }: { href: string; who: string; t: Words }) {
  return (
    <div className="hand">
      <Code href={href} label={t.scan(who)} />
      <div>
        <a className="quiet" href={href} target="_blank" rel="noopener">{t.sheet}</a>
        <p>{t.scan(who)}</p>
      </div>
    </div>
  );
}

export const Arrow = () => <svg width="7" height="12" viewBox="0 0 7 12" aria-hidden><path d="M6 1 1 6l5 5" /></svg>;
