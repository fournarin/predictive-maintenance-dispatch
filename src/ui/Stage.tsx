import { useEffect, useRef } from "react";
import { PlantScene, type MachineLook, type View } from "../scene/PlantScene";
import { arrange, type Spot } from "./labels";

export type Label = { key: string; line?: number; machine?: number; name: string; note: string; tone: "plain" | "hot" | "sent" | "stopped"; to: View };
type Props = {
  looks: MachineLook[];
  view: View;
  /** Room the words take, and the strip at the top that belongs to the header. */
  inset: { left: number; bottom: number; top: number };
  /** The machine to stay with on a small screen. */
  lead: number;
  labels: Label[];
  /** The plant's minute, and which lines ran in which minute. */
  minute: number;
  running: (line: number, minute: number) => boolean;
  /** Nobody can see the hall, so nothing is drawn. */
  hidden: boolean;
  /** Whether the picture answers to clicks. */
  live: boolean;
  onFail: () => void;
  onView: (v: View | "out") => void;
  onReady: () => void;
};

const small = () => innerWidth < 760;

/** The hall: draws the plant, keeps the labels on their machines, and turns clicks, wheel and pinch into a closer look. */
export function Stage(p: Props) {
  const { looks, view, inset, lead, labels, minute, running, hidden, live } = p;
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<PlantScene | null>(null);
  const tags = useRef(new Map<string, HTMLElement>());
  const now = useRef(p);
  now.current = p;

  useEffect(() => {
    const el = canvas.current!;
    let s: PlantScene;
    try {
      s = scene.current = new PlantScene(el);
    } catch {
      return p.onFail();
    }
    let frame = 0;
    let last = performance.now();
    let sharp = Math.min(devicePixelRatio, 2);
    let slow = 0;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fit = () => s.resize(el.clientWidth, el.clientHeight, sharp);
    const draw = (t: number) => {
      frame = requestAnimationFrame(draw);
      if (now.current.hidden) return void (last = t);
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      // Give up sharpness before smoothness.
      slow = dt > 1 / 42 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 45 && sharp > 1) (sharp = Math.max(1, sharp - 0.25)), (slow = 0), fit();
      s.render(calm ? 30 : ((performance.timeOrigin + t) / 1000) % 6000, dt);
      label(t);
    };
    const spots = new Map<string, Spot | null>();
    let arranged = -Infinity;
    /** Labels follow their machine every frame and look for a better place a few times a second. */
    const label = (t: number) => {
      const { labels, inset } = now.current;
      const at = new Map(labels.map((l) => [l.key, l.machine !== undefined ? s.locate(l.machine) : s.locateLine(l.line!)]));
      if (t - arranged > 400) {
        arranged = t;
        const asks = labels.flatMap((l) => {
          const q = at.get(l.key), tag = tags.current.get(l.key);
          return q && tag ? [{ id: l.key, ...q, w: (tag.firstElementChild as HTMLElement).offsetWidth, was: spots.get(l.key) ?? undefined, flat: l.machine === undefined }] : [];
        });
        const room = { l: inset.left ? inset.left - 20 : 12, r: el.clientWidth - 12, t: inset.top, b: el.clientHeight - inset.bottom };
        for (const [id, spot] of arrange(asks, s.crowd(), room)) spots.set(id, spot);
      }
      for (const [k, tag] of tags.current) {
        const q = at.get(k), spot = spots.get(k);
        tag.classList.toggle("lost", !q || !spot || s.moving);
        if (!q || !spot) continue;
        tag.style.transform = `translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px)`;
        tag.style.setProperty("--lift", `${spot.lift}px`);
        tag.classList.toggle("flip", spot.flip);
      }
    };
    (window as unknown as { label: () => void }).label = () => ((arranged = -Infinity), label(performance.now()));
    const ro = new ResizeObserver(fit);
    let dead = false;
    s.ready.then(() => {
      if (dead) return;
      fit();
      ro.observe(el);
      now.current.onReady();
      (window as unknown as { stage: PlantScene }).stage = s;
      if (!location.search.includes("still")) frame = requestAnimationFrame(draw);
    }, now.current.onFail);

    const lean = (e: PointerEvent) => e.pointerType === "mouse" && s.lean((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    addEventListener("pointermove", lean);

    // Rolling or pinching goes one step closer, to what is under the pointer, or one step back.
    let pull = 0, rested = 0;
    const step = (way: number, x: number, y: number) => {
      if (!now.current.live || performance.now() - rested < 900) return;
      const to = way > 0 ? s.pick(x, y) : "out";
      if (!to) return;
      rested = performance.now();
      now.current.onView(to);
    };
    const wheel = (e: WheelEvent) => {
      if (small() && !e.ctrlKey) return;
      e.preventDefault();
      if (performance.now() - rested < 900) return void (pull = 0);
      pull += e.deltaY * (e.ctrlKey ? 6 : 1);
      if (Math.abs(pull) > 90) step(-pull, e.offsetX, e.offsetY), (pull = 0);
    };
    let apart = 0;
    const gap = (e: TouchEvent) => Math.hypot(e.touches[0]!.clientX - e.touches[1]!.clientX, e.touches[0]!.clientY - e.touches[1]!.clientY);
    const touch = (e: TouchEvent) => e.touches.length === 2 && (apart = gap(e));
    const pinch = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      const g = gap(e) / apart;
      if (g > 1.25 || g < 0.8) {
        const b = el.getBoundingClientRect();
        step(g - 1, (e.touches[0]!.clientX + e.touches[1]!.clientX) / 2 - b.left, (e.touches[0]!.clientY + e.touches[1]!.clientY) / 2 - b.top);
        apart = gap(e);
      }
    };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("touchstart", touch, { passive: true });
    el.addEventListener("touchmove", pinch, { passive: false });
    return () => {
      dead = true;
      cancelAnimationFrame(frame);
      ro.disconnect();
      removeEventListener("pointermove", lean);
      s.dispose();
    };
  }, []);

  useEffect(() => scene.current?.setLooks(looks), [looks]);
  useEffect(() => scene.current?.setClock(minute, running), [minute, running]);
  useEffect(() => scene.current?.setInset(inset.left, inset.bottom), [inset.left, inset.bottom]);
  useEffect(() => scene.current?.follow(lead), [lead]);
  const first = useRef(true);
  const where = view.on === "plant" ? "" : `${view.on}${view.id}`;
  useEffect(() => {
    scene.current?.look(view, first.current);
    first.current = false;
  }, [where]);

  const at = (e: React.MouseEvent) => (live ? (scene.current?.pick(e.nativeEvent.offsetX, e.nativeEvent.offsetY) ?? null) : null);
  return (
    <div className="stage">
      <canvas
        ref={canvas}
        aria-hidden
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse" || !scene.current) return;
          const v = at(e);
          scene.current.hover = v;
          e.currentTarget.style.cursor = v ? "pointer" : "";
        }}
        onPointerLeave={() => scene.current && (scene.current.hover = null)}
        onClick={(e) => {
          const v = at(e);
          if (v) now.current.onView(v);
          else if (live && view.on !== "plant") now.current.onView("out");
        }}
      />
      {labels.map((l) => (
        <button
          key={l.key}
          className={`tag ${l.tone}${l.machine === undefined ? " line" : ""}${hidden ? " away" : ""}`}
          ref={(el) => void (el ? tags.current.set(l.key, el) : tags.current.delete(l.key))}
          onClick={() => p.onView(l.to)}
        >
          <span>
            <b>{l.name}</b> {l.note}
          </span>
        </button>
      ))}
    </div>
  );
}
