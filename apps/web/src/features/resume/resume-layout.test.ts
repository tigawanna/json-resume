import { describe, expect, it } from "vite-plus/test";
import {
  emptyResumeLayout,
  layoutIds,
  removeIdEverywhere,
  setEntities,
  type ResumeLayout,
} from "./resume-layout";

function layout(overrides: Partial<ResumeLayout> = {}): ResumeLayout {
  return { ...emptyResumeLayout(), sections: [], ...overrides };
}

describe("list helpers", () => {
  it("replaces a list, keeping selections for ids that stay", () => {
    const start = layout({
      skillGroups: [
        { id: "g1", skills: ["s1"] },
        { id: "g2", skills: ["s2"] },
      ],
    });
    const next = setEntities(start, "skillGroups", ["g3", "g1", "g1"]);
    expect(next.skillGroups).toEqual([
      { id: "g3", skills: [] },
      { id: "g1", skills: ["s1"] },
    ]);
    expect(layoutIds(next, "skillGroups")).toEqual(["g3", "g1"]);
  });
});

describe("removeIdEverywhere", () => {
  it("strips the id from lists, bullets and skills", () => {
    const start = layout({
      experiences: [{ id: "e1", bullets: ["x", "b1"] }],
      skillGroups: [{ id: "g1", skills: ["x"] }],
      projects: ["x", "p1"],
    });
    const next = removeIdEverywhere(start, "x");
    expect(next.experiences).toEqual([{ id: "e1", bullets: ["b1"] }]);
    expect(next.skillGroups).toEqual([{ id: "g1", skills: [] }]);
    expect(next.projects).toEqual(["p1"]);
  });
});
