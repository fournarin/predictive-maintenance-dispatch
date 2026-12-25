import { useState } from "react";
import { machineName, nameOf, type FaultKind } from "../engine/plant";
import type { BookOf } from "./book";
import { Arrow } from "./Hand";
import { MANUAL, PAGE, PROCEDURES, TITLES, type Title } from "./procedure";
import type { Lang, Words } from "./words";

const kindOf = (x: Title) => x.split("-")[1] as FaultKind;
const nameOfTitle = (x: Title, t: Words) => t.eng.title(x.startsWith("press"), kindOf(x));

/** The engineer decides which steps the technicians get, with the manual open beside them. */
export function Engineer({ book, lang, t }: { book: BookOf; lang: Lang; t: Words }) {
  const [open, setOpen] = useState<Title | null>(null);
  const { shelf, write, stateOf } = book;
  if (open) return <Check title={open} book={book} lang={lang} t={t} onBack={() => setOpen(null)} />;
  const todo = TITLES.filter((x) => stateOf(x) !== "approved");
  const order = [...todo, ...TITLES.filter((x) => stateOf(x) === "approved")];
  return (
    <div className="page eng">
      <h2>{t.eng.head(todo.length)}</h2>
      <p className="lead">{t.eng.more}</p>
      {shelf.remarks.length > 0 && (
        <ul className="remarks">
          {shelf.remarks.map((r) => (
            <li key={`${r.title}${r.step}${r.at}`}>
              <button onClick={() => setOpen(r.title)}><b>{nameOfTitle(r.title, t)}</b> {t.eng.remark(nameOf(r.who, r.at, lang), machineName(r.machine), r.step + 1)}</button>
              <button className="quiet" onClick={() => write((s) => ({ ...s, remarks: s.remarks.filter((x) => x !== r) }))}>{t.eng.solve}</button>
            </li>
          ))}
        </ul>
      )}
      <ul className="titles">
        {order.map((x) => (
          <li key={x} className={stateOf(x)}>
            <button onClick={() => setOpen(x)}><span>{nameOfTitle(x, t)}</span><i>{t.eng[stateOf(x)]}</i></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Check({ title, book, lang, t, onBack }: { title: Title; book: BookOf; lang: Lang; t: Words; onBack: () => void }) {
  const { shelf, write, stateOf } = book;
  const state = stateOf(title);
  const steps = PROCEDURES[lang][title].steps(title.startsWith("press") ? "P1" : "B1", 2);
  const page = MANUAL[lang][title];
  const ticks = shelf.ticks[title] ?? [];
  const own = steps.flatMap((s, i) => (s.lock ? [] : [i]));
  // A step without a line in the manual page has nothing to be checked against; it is the slow test run every repair ends with.
  const toCheck = own.filter((i) => steps[i]!.from !== undefined);
  const left = toCheck.filter((i) => !ticks.includes(i)).length;
  const [at, setAt] = useState<number | null>(null);
  const lit = at !== null ? steps[at]!.from : state === "draft" ? steps[toCheck.find((i) => !ticks.includes(i)) ?? -1]?.from : undefined;
  const set = (s: "approved" | "draft") => write((b) => ({ ...b, state: { ...b.state, [title]: s }, ticks: s === "draft" ? { ...b.ticks, [title]: [] } : b.ticks }));
  return (
    <div className={`page eng check${page ? "" : " alone"}`}>
      <button className="back" onClick={onBack}><Arrow />{t.eng.back}</button>
      <h2>{nameOfTitle(title, t)}</h2>
      <p>{t.eng[state]}</p>
      <div className="beside">
        <div>
          {state === "missing" ? (
            <button className="go" onClick={() => set("draft")}>{t.eng.make}</button>
          ) : (
            <>
              <ol className="steps">
                {steps.map((s, i) => (
                  <li key={i} className={`${s.lock ? "lock" : ""}${ticks.includes(i) || state === "approved" ? " done" : ""}`} onMouseEnter={() => setAt(i)} onMouseLeave={() => setAt(null)}>
                    <div>
                      <b>{s.do}</b>
                      {s.why && <span>{s.why}</span>}
                    </div>
                    {state === "draft" && toCheck.includes(i) && (
                      <button role="checkbox" aria-checked={ticks.includes(i)} onFocus={() => setAt(i)} onClick={() => write((b) => ({ ...b, ticks: { ...b.ticks, [title]: ticks.includes(i) ? ticks.filter((x) => x !== i) : [...ticks, i] } }))}>
                        {ticks.includes(i) ? t.eng.unok : t.eng.ok}
                      </button>
                    )}
                  </li>
                ))}
              </ol>
              <div className="act">
                {state === "draft" ? (
                  <>
                    <button className="go" disabled={left > 0} onClick={() => set("approved")}>{t.eng.approve}</button>
                    {left > 0 && <p className="small">{t.eng.left(left)}</p>}
                  </>
                ) : (
                  <button className="quiet" onClick={() => set("draft")}>{t.eng.again}</button>
                )}
              </div>
            </>
          )}
        </div>
        {page && (
          <aside>
            <h3>{t.eng.manual(PAGE[title])}</h3>
            <ol>{page.map((l, i) => <li key={l} className={lit === i ? "lit" : ""}>{l}</li>)}</ol>
          </aside>
        )}
      </div>
    </div>
  );
}
