import { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { beforeEach, describe, expect, it, vi } from "vitest";

const SOURCE = ["import math", "# %% a", "x = 1", "# %% b", "y = x + 1", "# %% c", "y"].join("\n");

const world = vi.hoisted(() => ({
  log: [] as string[],
  names: [] as string[],
  answer: true,
  status: "idle",
  failAt: null as string | null,
  cleared: true,
}));

const view = { state: EditorState.create({ doc: SOURCE }) } as unknown as EditorView;

vi.mock("../app/layout", () => ({
  setSidebarTab: (tab: string) => world.log.push(`tab: ${tab}`),
  setSidebarVisible: vi.fn(),
}));
vi.mock("../app/state", () => ({ activeFilePath: () => "/proj/train.py" }));
vi.mock("../app/toast", () => ({
  toast: (message: string) => world.log.push(`toast: ${message}`),
}));
vi.mock("../editor/view", () => ({ activeView: () => view }));
vi.mock("../ipc", () => ({
  confirm: (message: string, labels: { yes?: string; no?: string }) => {
    world.log.push(`ask: ${message} [${labels.yes} / ${labels.no}]`);
    return Promise.resolve(world.answer);
  },
}));
vi.mock("../spawn/controller", () => ({
  output: { system: (text: string) => world.log.push(`output: ${text}`) },
}));
vi.mock("./client", () => ({
  poolStatus: () => world.status,
  pool: () => ({
    restart: () => {
      world.log.push("restart");
      return Promise.resolve();
    },
    clearVariables: () => {
      world.log.push("clear");
      return Promise.resolve(world.cleared);
    },
  }),
}));
vi.mock("./inspectState", () => ({
  showConsoleSummary: () => {
    world.log.push("summary");
    return Promise.resolve();
  },
}));
vi.mock("./runPiece", async () => {
  const { cellCode } = await import("../editor/cells");
  return {
    consoleLostItsVariables: (restarted: boolean) => world.log.push(`forget: ${restarted}`),
    pieceForCell: (doc: Parameters<typeof cellCode>[0], cell: Parameters<typeof cellCode>[1]) => {
      const { code, startLine } = cellCode(doc, cell);
      return { code, startLine, endLine: cell.toLine, scope: "cell", from: cell.from, to: cell.to };
    },
    runPiece: (piece: { code: string }) => {
      world.log.push(`run: ${piece.code}`);
      return Promise.resolve(piece.code !== world.failAt);
    },
  };
});
vi.mock("./variables", () => ({
  refreshVariables: () => Promise.resolve(),
  variables: {
    get list() {
      return world.names.map((name) => ({ name }));
    },
  },
}));

const { stateCommands, restartAndRun } = await import("./stateCommands");

const command = (id: string) => {
  const found = stateCommands(() => true).find((c) => c.id === id);
  if (!found) throw new Error(`no command ${id}`);
  return found;
};
const SEVEN = ["df", "model", "X", "y", "a", "b", "c"];
const QUESTION =
  "Restart the console? These 7 variables will be cleared: df, model, X, y and 3 more. Files on disk are not changed.";

describe("commands that lose the console's variables", () => {
  beforeEach(() => {
    world.log.length = 0;
    world.names = [];
    world.answer = true;
    world.status = "idle";
    world.failAt = null;
    world.cleared = true;
  });

  it("restarts an empty console without asking", async () => {
    await command("pool.restart").run();
    expect(world.log).toEqual(["restart"]);
  });

  it("asks before restarting a console that holds variables, naming them", async () => {
    world.names = SEVEN;
    await command("pool.restart").run();
    expect(world.log).toEqual([`ask: ${QUESTION} [Restart / Keep variables]`, "restart"]);
  });

  it("keeps the console when the answer is no", async () => {
    world.names = SEVEN;
    world.answer = false;
    await command("pool.restart").run();
    await command("pool.restartRunAll").run();
    expect(world.log.filter((l) => !l.startsWith("ask"))).toEqual([]);
    expect(world.log).toHaveLength(2);
  });

  it("restarts and runs every cell from the top, one run per cell", async () => {
    world.names = SEVEN;
    await command("pool.restartRunAll").run();
    expect(world.log).toEqual([
      `ask: ${QUESTION} [Restart and run / Keep variables]`,
      "restart",
      "run: import math",
      "run: x = 1",
      "run: y = x + 1",
      "run: y",
    ]);
  });

  it("stops at the first cell that fails and says the rest were not run", async () => {
    world.failAt = "x = 1";
    await restartAndRun(null);
    expect(world.log).toEqual([
      "restart",
      "run: import math",
      "run: x = 1",
      "output: The cell at line 3 did not finish, so the cells below it were not run.",
    ]);
  });

  it("stops after the chosen cell", async () => {
    await restartAndRun(1);
    expect(world.log).toEqual(["restart", "run: import math", "run: x = 1"]);
  });

  it("runs nothing when the console could not start again", async () => {
    world.status = "croaked";
    await restartAndRun(null);
    expect(world.log).toEqual(["restart"]);
  });

  it("clears an empty console without asking", async () => {
    await command("pool.clearVariables").run();
    expect(world.log).toEqual([
      "clear",
      "forget: false",
      "output: Variables cleared. Imported libraries are still loaded.",
    ]);
  });

  it("asks before clearing variables, and says what a clear does not reset", async () => {
    world.names = SEVEN;
    await command("pool.clearVariables").run();
    expect(world.log[0]).toBe(
      "ask: Clear 7 variables? Imported libraries stay loaded, and settings changed inside them (random seeds, plot styles) are not reset. Restart for a completely fresh start. [Clear variables / Keep variables]",
    );
    expect(world.log.slice(1, 3)).toEqual(["clear", "forget: false"]);
    world.log.length = 0;
    world.answer = false;
    await command("pool.clearVariables").run();
    expect(world.log).toHaveLength(1);
  });

  it("says so when the console did not answer the clear", async () => {
    world.cleared = false;
    await command("pool.clearVariables").run();
    expect(world.log).toEqual([
      "clear",
      "toast: The Interactive Console did not answer, so nothing was cleared.",
    ]);
  });

  it("only offers Clear Variables while the console is ready", () => {
    expect(command("pool.clearVariables").enabled?.()).toBe(true);
    world.status = "busy";
    expect(command("pool.clearVariables").enabled?.()).toBe(false);
    world.status = "cold";
    expect(command("pool.clearVariables").enabled?.()).toBe(false);
  });

  it("opens the Variables tab with the summary for Inspect state, and asks nothing", async () => {
    world.names = SEVEN;
    await command("pool.inspectState").run();
    expect(world.log).toEqual(["tab: pool", "summary"]);
  });
});
