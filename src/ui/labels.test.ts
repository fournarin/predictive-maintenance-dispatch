import { expect, test } from "vitest";
import { arrange } from "./labels";

const room = { l: 0, t: 0, r: 1000, b: 600 };

test("labels on neighbouring robots do not cover each other", () => {
  const got = arrange(["1", "2", "3", "4"].map((id) => ({ id, x: 500 + +id * 20, y: 300, w: 140 })), [], room);
  const boxes = ["1", "2", "3", "4"].map((id) => {
    const s = got.get(id)!;
    const x = 500 + +id * 20;
    return { l: s.flip ? x - 140 : x, r: s.flip ? x : x + 140, b: 300 - s.lift, t: 300 - s.lift - 26 };
  });
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t).toBe(false);
});

test("a label turns round at the right edge and stays away from an arm", () => {
  expect(arrange([{ id: "1", x: 950, y: 300, w: 140 }], [], room).get("1")!.flip).toBe(true);
  expect(arrange([{ id: "1", x: 400, y: 300, w: 140 }], [{ machine: 2, x: 460, y: 255 }], room).get("1")).not.toEqual({ flip: false, lift: 34 });
});

test("a robot out of the picture gets no label", () => {
  expect(arrange([{ id: "1", x: -40, y: 300, w: 140 }], [], room).get("1")).toBeNull();
});
