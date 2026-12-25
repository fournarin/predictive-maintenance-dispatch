import { useEffect, useRef } from "react";
import { LineScene, ROBOTS, type RobotLook } from "../scene/LineScene";

type Props = {
  looks: RobotLook[];
  watching: number;
  inset: { left: number; bottom: number };
  labels: { robot: number; name: string; note: string; hot: boolean }[];
  lineStopped: boolean;
  onPick: (robot: number) => void;
  onReady: () => void;
};

/** The hall: draws the line, keeps the labels on their robots, and says which robot was clicked. */
export function Stage({ looks, watching, inset, labels, lineStopped, onPick, onReady }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<LineScene | null>(null);
  const tags = useRef(new Map<number, HTMLElement>());
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    const el = canvas.current!;
    const s = (scene.current = new LineScene(el));
    let frame = 0;
    let last = performance.now();
    let sharp = Math.min(devicePixelRatio, 2);
    let slow = 0;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fit = () => s.resize(el.clientWidth, el.clientHeight, sharp);
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      // Give up sharpness before smoothness.
      slow = dt > 1 / 42 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 45 && sharp > 1) (sharp = Math.max(1, sharp - 0.25)), (slow = 0), fit();
      s.render(calm ? 30 : (performance.timeOrigin + now) / 1000 % 6000, dt);
      for (const [i, tag] of tags.current) {
        const p = s.locate(i, 0.5);
        if (!p) continue;
        tag.style.transform = `translate(${p.x.toFixed(1)}px,${Math.max(p.y, 146).toFixed(1)}px)`;
        tag.classList.toggle("flip", p.x > el.clientWidth - 130);
      }
    };
    const ro = new ResizeObserver(fit);
    let dead = false;
    s.ready.then(() => {
      if (dead) return;
      fit();
      ro.observe(el);
      onReady();
      (window as unknown as { stage: LineScene }).stage = s;
      if (!location.search.includes("still")) frame = requestAnimationFrame(draw);
    });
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
          key={l.robot}
          className={`tag${l.hot ? " hot" : ""}${watching >= 0 ? " away" : ""}`}
          ref={(el) => void (el ? tags.current.set(l.robot, el) : tags.current.delete(l.robot))}
          onClick={() => onPick(l.robot)}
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
export { ROBOTS };
