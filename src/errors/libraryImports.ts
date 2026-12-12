/**
 * Imports that found the wrong thing: a file of the student's own named like
 * a real module (`random.py`), and a name that the module does not have.
 * Pure, like `library.ts`. A missing module is in `library.ts`.
 */
import { define } from "./entry";
import { isLibraryPath } from "./frames";
import { isRealModule } from "./packages";
import type { Explanation } from "./types";

function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

// 1b. A project file named like a module --------------------------------------

interface Shadowed {
  module: string;
  /** What the code asked the module for, when the message says. */
  wanted: string | null;
  /** The student's file, when the message gives its path. */
  path: string | null;
}

/** Shared with the wrong-attribute card, whose probe finds the file on disk. */
export function describeShadowed({ module, wanted, path }: Shadowed): Explanation {
  const file = path ? fileName(path) : `${module}.py`;
  return {
    id: "shadowed-module",
    title: `A file in your project is named ${file}, so Python loaded it instead of the real ${module}`,
    body: [
      `import ${module} looks in your own folder first. It found your ${file} and never reached the real ${module}${wanted ? `, which is why ${wanted} is missing` : ""}.`,
    ],
    facts: path ? [{ label: "Your file", value: path }] : [],
    todo: [`Rename your file (for example to my_${file}) and run again.`],
  };
}

const shadowedModule = define<Shadowed>({
  id: "shadowed-module",
  matches(type, message) {
    if (type !== "AttributeError" && type !== "ImportError") return null;
    const wanted =
      /has no attribute '([^']+)'/.exec(message)?.[1] ??
      /^cannot import name '([^']+)'/.exec(message)?.[1] ??
      null;
    // Python 3.13 and later say it themselves.
    const renaming =
      /(?:module|from) '([\w.]+)' .*\(consider renaming '(.+?)' (?:since|if) it has the same name as/.exec(
        message,
      );
    if (renaming?.[1] && renaming[2]) {
      return { module: renaming[1], wanted, path: renaming[2] };
    }
    // Before 3.13: the file imports itself, or is imported half-way through.
    const partial = /partially initialized module '(\w+)'.*?(?:\(([^()]+\.py)\))?$/.exec(message);
    if (partial?.[1] && isRealModule(partial[1])) {
      return { module: partial[1], wanted, path: partial[2] ?? null };
    }
    // Before 3.13, `from random import randint` names the file it looked in.
    const from = /^cannot import name '[^']+' from '(\w+)' \((.+\.py)\)/.exec(message);
    if (
      from?.[1] &&
      from[2] &&
      isRealModule(from[1]) &&
      fileName(from[2]) === `${from[1]}.py` &&
      !isLibraryPath(from[2])
    ) {
      return { module: from[1], wanted, path: from[2] };
    }
    return null;
  },
  describe: describeShadowed,
});

// 1c. A name the module does not have -----------------------------------------

interface BadImportName {
  name: string;
  module: string;
  /** The student's own file, when that is where Python looked. */
  ownFile: string | null;
  suggestion: string | null;
}

const badImportName = define<BadImportName>({
  id: "bad-import-name",
  matches(type, message) {
    if (type !== "ImportError") return null;
    const m =
      /^cannot import name '([^']+)' from '([\w.]+)'(?: \((.*?)\))?(?:\. Did you mean: '([^']+)'\?)?/.exec(
        message,
      );
    if (!m?.[1] || !m[2]) return null;
    const path = m[3] ?? "";
    const own = /\.py$/.test(path) && !isLibraryPath(path) ? fileName(path) : null;
    return { name: m[1], module: m[2], ownFile: own, suggestion: m[4] ?? null };
  },
  describe({ name, module, ownFile, suggestion }) {
    const todo = suggestion ? [`Python suggests ${suggestion}: probably a typo.`] : [];
    if (ownFile) {
      todo.push(
        `Open ${ownFile} and check the spelling and capital letters of ${name}. If it was added a moment ago, make sure ${ownFile} is saved.`,
      );
      return {
        id: "bad-import-name",
        title: `${ownFile} has nothing called ${name}`,
        body: [
          `from ${module} import ${name} looks inside your file ${ownFile} for a function, class or variable named ${name}, and there is none.`,
        ],
        todo,
      };
    }
    if (!suggestion) todo.push("Check the spelling and capital letters.");
    return {
      id: "bad-import-name",
      title: `${module} has nothing called ${name} to import`,
      body: [
        `from ${module} import ${name} asks ${module} for something named ${name}, and ${module} has nothing with exactly that name.`,
      ],
      todo,
    };
  },
});

export { badImportName, shadowedModule };
