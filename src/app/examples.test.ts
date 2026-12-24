import { beforeEach, describe, expect, it, vi } from "vitest";

/** A pretend disk: every path that exists, and the text of the files. */
const disk = new Map<string, string | null>();
let renameFails = false;

vi.mock("@tauri-apps/api/path", () => ({
  documentDir: () => Promise.resolve("/home/sam/Documents"),
}));
vi.mock("../ipc", () => ({
  joinPath: (...parts: string[]) => parts.join("/"),
  pathExists: (path: string) => Promise.resolve(disk.has(path)),
  makeDir: (path: string) => {
    disk.set(path, null);
    return Promise.resolve();
  },
  writeText: (path: string, text: string) => {
    disk.set(path, text);
    return Promise.resolve();
  },
  renamePath: (from: string, to: string) => {
    if (renameFails) return Promise.reject(new Error("in use"));
    for (const [path, text] of [...disk]) {
      if (path !== from && !path.startsWith(`${from}/`)) continue;
      disk.delete(path);
      disk.set(to + path.slice(from.length), text);
    }
    return Promise.resolve();
  },
}));
const resetExampleOutput = vi.fn();
vi.mock("../spawn/controller", () => ({ resetExampleOutput }));
const openBrood = vi.fn<(dir: string) => void>();
const openFile = vi.fn<(path: string) => Promise<void>>(() => Promise.resolve());
vi.mock("./state", () => ({ openBrood, openFile }));

const {
  exampleFiles,
  openExamples,
  EXAMPLES_FOLDER,
  FIRST_FILE,
  FIRST_MODEL_FOLDER,
  OLD_TOUR_FOLDER,
  TOUR_FOLDER,
} = await import("./examples");

const ROOT = `/home/sam/Documents/${EXAMPLES_FOLDER}`;
const inFolder = (folder: string) =>
  exampleFiles()
    .filter((f) => f.name.startsWith(`${folder}/`))
    .map((f) => f.name.slice(folder.length + 1));

beforeEach(() => {
  disk.clear();
  disk.set("/home/sam/Documents", null);
  renameFails = false;
  openBrood.mockClear();
  openFile.mockClear();
});

describe("the bundled examples", () => {
  it("start with a numbered beginner set, in order", () => {
    const top = exampleFiles()
      .map((f) => f.name)
      .filter((name) => !name.includes("/"));
    expect(top[0]).toBe(FIRST_FILE.basics);
    expect(top).toHaveLength(9);
    expect(top.every((name) => /^\d\d_[a-z_]+\.py$/.test(name))).toBe(true);
    expect([...top].sort()).toEqual(top);
  });

  it("keep beginner files free of what a first-week learner has not met", () => {
    const basics = exampleFiles().filter((f) => !f.name.includes("/"));
    for (const file of basics) {
      expect(file.text, file.name).not.toMatch(/__name__|->|: (str|int|float)\b|\bclass \b/);
      expect(file.text.startsWith("# "), file.name).toBe(true);
    }
  });

  it("hold the five first-model exercises, their table and a README, and not the generator", () => {
    expect(inFolder(FIRST_MODEL_FOLDER)).toEqual([
      "1_count_empty_cells.py",
      "2_inspect_and_fix.py",
      "3_train_and_inspect.py",
      "4_learning_rate.py",
      "5_held_out.py",
      "fruit.csv",
      "README.md",
    ]);
    expect(exampleFiles().map((f) => f.name)).toContain(FIRST_FILE.firstModel);
  });

  it("copy fruit.csv as the text it is, header first, one row per line", () => {
    const csv = exampleFiles().find((f) => f.name === `${FIRST_MODEL_FOLDER}/fruit.csv`);
    const lines = csv?.text.split("\n") ?? [];
    expect(lines[0]).toBe("id,weight_g,width_mm,colour,kind");
    // 121 rows of data, and the last line ends with a line break.
    expect(lines).toHaveLength(123);
    expect(csv?.text).not.toContain("\r");
  });

  it("write every first-model exercise as a plain script with its prompts in comments", () => {
    const exercises = exampleFiles().filter(
      (f) => f.name.startsWith(`${FIRST_MODEL_FOLDER}/`) && f.name.endsWith(".py"),
    );
    for (const file of exercises) {
      expect(file.text.startsWith("# "), file.name).toBe(true);
      // A line to write a prediction on, before anything runs.
      expect(file.text, file.name).toMatch(/^# My (guess|prediction|answer|choice):$/m);
      // A missing package shows the real error; nothing catches it.
      expect(file.text, file.name).not.toMatch(/except (ImportError|ModuleNotFoundError)/);
      expect(file.text, file.name).not.toContain("—");
    }
  });

  it("let a missing package fail with the real error in the tour too", () => {
    const tour = exampleFiles().filter((f) => f.name.startsWith(`${TOUR_FOLDER}/`));
    expect(tour.length).toBeGreaterThan(0);
    for (const name of ["dataframe.py", "torch_train.py"]) {
      const file = tour.find((f) => f.name === `${TOUR_FOLDER}/${name}`);
      expect(file?.text, name).not.toMatch(/ImportError|sys\.exit|uv add/);
    }
  });

  it("say that overfit.py is a simulation, in its docstring and in what it prints", () => {
    const text = exampleFiles().find((f) => f.name === `${TOUR_FOLDER}/overfit.py`)?.text ?? "";
    const said = "This is a simulation: the numbers come from formulas, not from a model.";
    expect(text.split('"""')[1]).toContain(said);
    expect(text).toContain(`print("${said}")`);
  });
});

describe("Try an example", () => {
  it("copies all three sets and opens the first basics file", async () => {
    await openExamples("basics");
    for (const file of exampleFiles()) expect(disk.get(`${ROOT}/${file.name}`)).toBe(file.text);
    expect(disk.has(`${ROOT}/${FIRST_MODEL_FOLDER}/make_fruit.py`)).toBe(false);
    expect(openBrood).toHaveBeenCalledWith(ROOT);
    expect(openFile).toHaveBeenCalledWith(`${ROOT}/01_hello.py`);
  });

  it("opens exercise 1 for My first model, in the same project", async () => {
    resetExampleOutput.mockClear();
    await openExamples("firstModel");
    expect(resetExampleOutput).toHaveBeenCalledOnce();
    expect(openBrood).toHaveBeenCalledWith(ROOT);
    expect(openFile).toHaveBeenCalledWith(`${ROOT}/${FIRST_MODEL_FOLDER}/1_count_empty_cells.py`);
    expect(disk.has(`${ROOT}/${FIRST_MODEL_FOLDER}/fruit.csv`)).toBe(true);
  });

  it("never overwrites a file that is already there, and brings back a deleted one", async () => {
    await openExamples("firstModel");
    const exercise = `${ROOT}/${FIRST_MODEL_FOLDER}/4_learning_rate.py`;
    const table = `${ROOT}/${FIRST_MODEL_FOLDER}/fruit.csv`;
    disk.set(exercise, "# My prediction: higher\nLR = 0.015\n");
    disk.set(table, "id,weight_g\nF001,unknown\n");
    disk.delete(`${ROOT}/02_variables.py`);
    await openExamples("basics");
    expect(disk.get(exercise)).toBe("# My prediction: higher\nLR = 0.015\n");
    expect(disk.get(table)).toBe("id,weight_g\nF001,unknown\n");
    expect(disk.get(`${ROOT}/02_variables.py`)).toContain("# 2. Variables");
  });

  it("renames a tour folder from before the rename, keeping the student's files", async () => {
    disk.set(ROOT, null);
    disk.set(`${ROOT}/${OLD_TOUR_FOLDER}`, null);
    disk.set(`${ROOT}/${OLD_TOUR_FOLDER}/train.py`, "LR = 3  # mine\n");
    disk.set(`${ROOT}/${OLD_TOUR_FOLDER}/my_notes.py`, "print('mine')\n");
    await openExamples("basics");
    expect(disk.has(`${ROOT}/${OLD_TOUR_FOLDER}`)).toBe(false);
    expect(disk.get(`${ROOT}/${TOUR_FOLDER}/train.py`)).toBe("LR = 3  # mine\n");
    expect(disk.get(`${ROOT}/${TOUR_FOLDER}/my_notes.py`)).toBe("print('mine')\n");
    // Files the old folder did not have are filled in.
    expect(disk.has(`${ROOT}/${TOUR_FOLDER}/overfit.py`)).toBe(true);
  });

  it("leaves both folders alone when the old and the new tour both exist", async () => {
    disk.set(ROOT, null);
    disk.set(`${ROOT}/${OLD_TOUR_FOLDER}`, null);
    disk.set(`${ROOT}/${OLD_TOUR_FOLDER}/train.py`, "old\n");
    disk.set(`${ROOT}/${TOUR_FOLDER}`, null);
    disk.set(`${ROOT}/${TOUR_FOLDER}/train.py`, "new\n");
    await openExamples("basics");
    expect(disk.get(`${ROOT}/${OLD_TOUR_FOLDER}/train.py`)).toBe("old\n");
    expect(disk.get(`${ROOT}/${TOUR_FOLDER}/train.py`)).toBe("new\n");
  });

  it("keeps the old folder and still opens the examples when the rename fails", async () => {
    disk.set(ROOT, null);
    disk.set(`${ROOT}/${OLD_TOUR_FOLDER}`, null);
    disk.set(`${ROOT}/${OLD_TOUR_FOLDER}/train.py`, "LR = 3  # mine\n");
    renameFails = true;
    await openExamples("firstModel");
    expect(disk.get(`${ROOT}/${OLD_TOUR_FOLDER}/train.py`)).toBe("LR = 3  # mine\n");
    expect(disk.get(`${ROOT}/${TOUR_FOLDER}/train.py`)).toContain("random.seed(7)");
    expect(openFile).toHaveBeenCalledWith(`${ROOT}/${FIRST_FILE.firstModel}`);
  });
});
