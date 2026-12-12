/**
 * FileNotFoundError: the path, the folder the program ran in, and, after a
 * look at the disk, where the file really is and the button that runs from
 * there. `describe` is pure; `probe` gets a filesystem passed in. Also the
 * errors from using a file the wrong way: a folder, a closed file, the wrong
 * mode.
 */
import { define } from "./entry";
import { entryFrame, userFrame } from "./frames";
import type { ErrorContext, Explanation } from "./types";

/** `data/train.csv` when under `root`, else the path as given. */
function shorten(path: string, root: string | null): string {
  if (root && (path.startsWith(`${root}/`) || path.startsWith(`${root}\\`))) {
    return path.slice(root.length + 1);
  }
  return path;
}

// 5. File not found ----------------------------------------------------------

interface MissingFile {
  path: string;
  /** The user's file, so the probe can look next to it. */
  script: string | null;
}

function isAbsolute(path: string): boolean {
  return path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path) || path.startsWith("\\\\");
}

const missingFile = define<MissingFile>({
  id: "missing-file",
  matches(type, message, frames) {
    if (type !== "FileNotFoundError") return null;
    const m = /['"]([^'"]+)['"]/.exec(message);
    if (!m?.[1]) return null;
    // The message shows the path's repr, so on Windows every backslash is
    // doubled: 'data\\train.csv'. Show (and look for) the real path.
    const path = m[1].replace(/\\\\/g, "\\");
    return { path, script: userFrame(frames)?.file ?? entryFrame(frames)?.file ?? null };
  },
  describe(details, context) {
    return describeMissingFile(details, context, []);
  },
  async probe(details, context, fs) {
    if (isAbsolute(details.path)) return null;
    const { path, script } = details;
    const root = context.projectRoot;
    const cwd = context.cwd;
    if (cwd && (await fs.exists(fs.join(cwd, path)))) {
      const found = describeMissingFile(details, context, []);
      found.title = `${path} exists now`;
      found.body = [`It was missing when this ran; it is in ${shorten(cwd, root)} now. Run again.`];
      found.todo = [];
      return found;
    }
    if (root && root !== cwd && (await fs.exists(fs.join(root, path)))) {
      return describeMissingFile(
        details,
        context,
        [
          `The file does exist, in the project root: ${shorten(fs.join(root, path), root)}. The program ran in ${describeDir(cwd, root)}, so the relative path started from the wrong folder.`,
        ],
        [{ kind: "workingDirectory", mode: "project", file: script }],
      );
    }
    const beside = script ? fs.dirName(script) : null;
    if (beside && beside !== cwd && (await fs.exists(fs.join(beside, path)))) {
      return describeMissingFile(
        details,
        context,
        [
          `The file does exist, next to your script: ${shorten(fs.join(beside, path), root)}. The program ran in ${describeDir(cwd, root)}, so the relative path started from the wrong folder.`,
        ],
        [{ kind: "workingDirectory", mode: "file", file: script }],
      );
    }
    const nowhere = `Nothing named ${path} is in ${describeDir(cwd, root)}${root && root !== cwd ? " or in the project root" : ""}.`;
    // Saving into a folder that is not there fails the same way as reading
    // a file that is not there, but the file is not supposed to exist yet.
    const folder = folderPart(path);
    if (folder !== null && cwd) {
      let exists = false;
      for (const dir of new Set([cwd, root, beside])) {
        if (dir && (await fs.exists(fs.join(dir, folder)))) exists = true;
      }
      if (!exists) {
        const missing = describeMissingFile(details, context, [
          nowhere,
          `The folder ${folder} does not exist either. Python creates new files, but not the folders they go in.`,
        ]);
        missing.title = `The folder ${folder} does not exist`;
        missing.todo = [
          `If the program saves a new file there, create the folder first: in the project panel, or by adding os.makedirs('${folder}', exist_ok=True) before this line (with import os at the top).`,
          "If the program reads a file from there, check the folder's name and where it is.",
        ];
        return missing;
      }
    }
    return describeMissingFile(details, context, [nowhere]);
  },
});

/** `out` in `out/scores.csv`; null for a bare file name. */
function folderPart(path: string): string | null {
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return cut > 0 ? path.slice(0, cut) : null;
}

function describeDir(cwd: string | null, root: string | null): string {
  if (!cwd) return "its working directory";
  if (cwd === root) return "the project root";
  return shorten(cwd, root);
}

function describeMissingFile(
  { path }: MissingFile,
  context: ErrorContext,
  extra: string[],
  actions: Explanation["actions"] = [],
): Explanation {
  const relative = !isAbsolute(path);
  const facts = [{ label: "File", value: path }];
  if (relative && context.cwd) facts.push({ label: "Looked in", value: context.cwd });
  return {
    id: "missing-file",
    title: `Python could not find the file ${path}`,
    body: [
      relative
        ? `A file name on its own is looked for in the folder the program runs in${context.cwd ? " (shown below)" : ""}, which is not always the folder the .py file is in.`
        : `Nothing exists at that exact path.`,
      ...extra,
    ],
    facts,
    todo:
      extra.length > 0
        ? []
        : ["Check the spelling, the folder, and the file extension (train.csv vs train.csv.txt)."],
    actions,
  };
}

// 5b. Opened the wrong way ----------------------------------------------------

type FileMode =
  | { kind: "folder"; path: string }
  | { kind: "read-only" }
  | { kind: "write-only" }
  | { kind: "closed" };

const fileMode = define<FileMode>({
  id: "file-mode",
  matches(type, message) {
    if (type === "IsADirectoryError") {
      const m = /['"]([^'"]+)['"]/.exec(message);
      return m?.[1] ? { kind: "folder", path: m[1].replace(/\\\\/g, "\\") } : null;
    }
    if (type === "UnsupportedOperation") {
      if (/^not writable/.test(message)) return { kind: "read-only" };
      if (/^not readable/.test(message)) return { kind: "write-only" };
      return null;
    }
    if (type === "ValueError" && /^I\/O operation on closed file/.test(message)) {
      return { kind: "closed" };
    }
    return null;
  },
  describe(details) {
    switch (details.kind) {
      case "folder":
        return {
          id: "file-mode",
          title: `${details.path} is a folder, not a file`,
          body: [
            `open() reads and writes files. ${details.path} is a folder, so there is nothing in it for open() to read or write directly.`,
          ],
          todo: [`Add the name of the file inside the folder: open('${details.path}/scores.txt').`],
        };
      case "read-only":
        return {
          id: "file-mode",
          title: "The file was opened for reading, so it cannot be written to",
          body: [
            "open(name) with nothing after the name opens a file for reading only. Writing needs a second value that says so.",
          ],
          todo: [
            "Open it with 'w' to replace what is in the file, or 'a' to add to the end: open(name, 'w').",
          ],
        };
      case "write-only":
        return {
          id: "file-mode",
          title: "The file was opened for writing, so it cannot be read",
          body: [
            "open(name, 'w') and open(name, 'a') open a file for writing only. 'w' also empties the file as soon as it is opened.",
          ],
          todo: ["To read the file, open it again without the 'w' or 'a': open(name)."],
        };
      case "closed":
        return {
          id: "file-mode",
          title: "The file was already closed",
          body: [
            "A file can only be read or written while it is open. It closes when close() is called, or when the with block that opened it ends.",
          ],
          todo: [
            "Keep the code that uses the file inside the with block, indented under the with line.",
          ],
        };
    }
  },
});

export { fileMode, missingFile };
