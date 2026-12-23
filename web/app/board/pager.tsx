import Link from "next/link";

import type { Href } from "./rows";

/** One pile's pager: shown only when the pile is longer than a page (PLAN 7.2). */
export function Pager({
  what,
  paged,
  param,
  href,
}: {
  what: string;
  paged: { page: number; pages: number; from: number; to: number; total: number };
  param: "page" | "hpage";
  href: Href;
}) {
  if (paged.pages <= 1) return null;
  return (
    <nav className="meta bd3-count" aria-label={`หน้าของ${what}`}>
      {`${what} ${paged.from}–${paged.to} จาก ${paged.total}`}
      {paged.page > 1 && (
        <>
          {" · "}
          <Link className="bd3-pager" href={href({ [param]: String(paged.page - 1), wo: null })}>
            ก่อนหน้า
          </Link>
        </>
      )}
      {paged.page < paged.pages && (
        <>
          {" · "}
          <Link className="bd3-pager" href={href({ [param]: String(paged.page + 1), wo: null })}>
            หน้าถัดไป
          </Link>
        </>
      )}
    </nav>
  );
}
