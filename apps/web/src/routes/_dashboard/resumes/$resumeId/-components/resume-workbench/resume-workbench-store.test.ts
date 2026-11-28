import { createDefaultResume } from "@/features/resume/resume-schema";
import { describe, expect, it } from "vite-plus/test";
import { createResumeWorkbenchStore } from "./resume-workbench-store";

function createWorkbench() {
  return createResumeWorkbenchStore({ resumeId: "page", openedDocument: createDefaultResume() });
}

describe("createResumeWorkbenchStore", () => {
  it("keeps its own copy of the opened document", () => {
    const openedDocument = createDefaultResume();
    const { store } = createResumeWorkbenchStore({ resumeId: "page", openedDocument });
    openedDocument.meta.templateId = "modern";
    expect(store.state.openedDocument.meta.templateId).not.toBe("modern");
  });

  it("starts each turn from the active résumé and keeps the first baseline of a switched-to résumé", () => {
    const { store, actions } = createWorkbench();
    actions.startTurn("page-before");
    expect(store.state.ai.turnBaselines).toEqual({ page: "page-before" });

    actions.setActiveResume("clone", "clone-at-copy");
    actions.setActiveResume("clone", "clone-later");
    expect(store.state.ai.activeResumeId).toBe("clone");
    expect(store.state.ai.turnBaselines).toEqual({ page: "page-before", clone: "clone-at-copy" });

    actions.startTurn("clone-next-turn");
    expect(store.state.ai.turnBaselines).toEqual({ clone: "clone-next-turn" });

    actions.resetActiveResume();
    expect(store.state.ai.activeResumeId).toBe("page");
  });

  it("detaches the active résumé so a turn starts without a diff baseline", () => {
    const { store, actions } = createWorkbench();
    actions.detachActiveResume();
    expect(store.state.ai.activeResumeId).toBeNull();

    actions.startTurn("page-before");
    expect(store.state.ai.turnBaselines).toEqual({});

    actions.resetActiveResume();
    expect(store.state.ai.activeResumeId).toBe("page");
  });
});
