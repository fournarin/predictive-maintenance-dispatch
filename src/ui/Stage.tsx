import { useEffect, useRef } from "react";
import { LineScene, type RobotLook } from "../scene/LineScene";
import { arrange, type Spot } from "./labels";

type Props = {
  looks: RobotLook[];
  watching: number;
  /** Room the words take, and the strip at the top that belongs to the header. */
  inset: { left: number; bottom: number; top: number };
  /** The robot to stay with on a small screen. */
  lead: number;
  labels: { machine: number; name: string; note: string; hot: boolean }[];
  lineStopped: boolean;
  /** Nobody can see the hall, so nothing is drawn. */
  hidden: boolean;
  onFail: () => void;
  onPick: (machine: number) => void;
  onReady: () => void;
};

/** The hall: draws the line, keeps the labels on their robots, and says which robot was clicked. */
export function Stage({ looks, watching, inset, lead, labels, lineStopped, hidden, onFail, onPick, onReady }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<LineScene | null>(null);
  const tags = useRef(new Map<number, HTMLElement>());
  const pick = useRef(onPick);
  const told = useRef({ labels, inset, watching, hidden });
  told.current = { labels, inset, watching, hidden };
  pick.current = onPick;

  useEffect(() => {
    const el = canvas.current!;
    let s: LineScene;
    try {
      s = scene.current = new LineScene(el);
    } catch {
      return onFail();
    }
    let frame = 0;
    let last = performance.now();
    let sharp = Math.min(devicePixelRatio, 2);
    let slow = 0;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fit = () => s.resize(el.clientWidth, el.clientHeight, sharp);
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (told.current.hidden) return void (last = now);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      // Give up sharpness before smoothness.
      slow = dt > 1 / 42 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 45 && sharp > 1) (sharp = Math.max(1, sharp - 0.25)), (slow = 0), fit();
      s.render(calm ? 30 : (performance.timeOrigin + now) / 1000 % 6000, dt);
      label(now);
    };
    const spots = new Map<number, Spot | null>();
    let arranged = -Infinity;
    /** Labels follow their robot every frame and look for a better place a few times a second. */
    const label = (now: number) => {
      const { labels, inset, watching } = told.current;
      const at = new Map(labels.map((l) => [l.machine, s.locate(l.machine, 0.35)]));
      if (now - arranged > 400 && watching < 0) {
        arranged = now;
        const asks = labels.flatMap((l) => {
          const p = at.get(l.machine), tag = tags.current.get(l.machine);
          return p && tag ? [{ id: l.machine, ...p, w: (tag.firstElementChild as HTMLElement).offsetWidth, was: spots.get(l.machine) ?? undefined }] : [];
        });
        const room = { l: inset.left ? inset.left + 24 : 12, r: el.clientWidth - 12, t: inset.top, b: el.clientHeight - inset.bottom };
        for (const [id, spot] of arrange(asks, s.crowd(), room)) spots.set(id, spot);
      }
      for (const [i, tag] of tags.current) {
        const p = at.get(i), spot = spots.get(i);
        tag.classList.toggle("lost", !p || !spot);
        if (!p || !spot) continue;
        tag.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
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
      onReady();
      (window as unknown as { stage: LineScene }).stage = s;
      if (!location.search.includes("still")) frame = requestAnimationFrame(draw);
    }, onFail);
    const lean = (e: PointerEvent) => e.pointerType === "mouse" && s.lean((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    addEventListener("pointermove", lean);
    return () => {
      dead = true;
      cancelAnimationFrame(frame);
      ro.disconnect();
      removeEventListener("pointermove", lean);
      s.dispose();
    };
  }, []);

  useEffect(() => scene.current?.setLooks(looks), [looks]);
  useEffect(() => scene.current?.setInset(inset.left, inset.bottom), [inset.left, inset.bottom]);
  useEffect(() => scene.current?.follow(lead), [lead]);
  const first = useRef(true);
  useEffect(() => {
    scene.current?.look(watching, first.current);
    first.current = false;
  }, [watching]);
  useEffect(() => {
    if (scene.current) scene.current.lineStopped = lineStopped;
  }, [lineStopped]);

  const at = (e: React.MouseEvent) => scene.current?.pick(e.nativeEvent.offsetX, e.nativeEvent.offsetY) ?? -1;
  return (
    <div className="stage">
      <canvas
        ref={canvas}
        aria-hidden
        onPointerMove={(e) => {
          const i = at(e);
          if (scene.current) scene.current.hover = i;
          e.currentTarget.style.cursor = i >= 0 ? "pointer" : "";
        }}
        onPointerLeave={() => scene.current && (scene.current.hover = -1)}
        onClick={(e) => pick.current(at(e))}
      />
      {labels.map((l) => (
        <button
          key={l.machine}
          className={`tag${l.hot ? " hot" : ""}${watching >= 0 || hidden ? " away" : ""}`}
          ref={(el) => void (el ? tags.current.set(l.machine, el) : tags.current.delete(l.machine))}
          onClick={() => onPick(l.machine)}
          tabIndex={watching >= 0 ? -1 : 0}
        >
          <span>
            <b>{l.name}</b> {l.note}
          </span>
        </button>
      ))}
    </div>
  );
}
