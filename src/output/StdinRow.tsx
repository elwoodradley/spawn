/**
 * Where a running program's input is typed. Enter sends the line; Ctrl-D
 * sends EOF.
 *
 * It lives inside the output, at the end of what the program has printed.
 * When the program has left a question on the last line (`input("Name: ")`),
 * it is drawn on that very line (`inline`), so the answer is typed where the
 * question is. Nothing is drawn when nothing is running.
 */
import { createEffect, createSignal, on, onMount, Show } from "solid-js";

import { poolStatus } from "../pool/client";
import {
  closeStdin,
  runStartedAt,
  spawnStatus,
  stdinFocusTick,
  writeStdin,
} from "../spawn/controller";

/** Shared by the inline and end-of-output forms, so a half-typed answer
 *  survives the switch between them. */
const [value, setValue] = createSignal("");

export const stdinRunning = () => spawnStatus() === "running" || poolStatus() === "busy";

/** When a key that types a character last went into the code editor. */
let lastTypedInCode = 0;
if (typeof document !== "undefined") {
  document.addEventListener(
    "keydown",
    (event) => {
      const target = event.target;
      const typing = event.key.length === 1 && !event.ctrlKey && !event.metaKey;
      if (typing && target instanceof Element && target.closest(".cm-content")) {
        lastTypedInCode = Date.now();
      }
    },
    true,
  );
}

/** Is the student in the middle of writing code during this run? */
function writingCode(): boolean {
  const inEditor = document.activeElement?.closest(".cm-editor") != null;
  return inEditor && lastTypedInCode > runStartedAt();
}

export default function StdinRow(props: { inline?: boolean }) {
  let input: HTMLInputElement | undefined;

  // Only when asked for (the "answer the program" command), never just
  // because the box was drawn again.
  createEffect(on(stdinFocusTick, () => input?.focus(), { defer: true }));

  // A new run starts with an empty answer.
  createEffect(
    on(
      spawnStatus,
      (status) => {
        if (status === "running") setValue("");
      },
      { defer: true },
    ),
  );

  // A question just appeared: put the cursor in the answer, so it can be
  // typed straight after pressing Run. The one exception is a student who
  // has gone back to writing code while the program runs.
  onMount(() => {
    if (props.inline && !writingCode()) input?.focus();
  });

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      const text = value();
      setValue("");
      void writeStdin(text);
    } else if (
      event.key === "d" &&
      event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey &&
      // Only a program started with Run, and only on an empty line (as in a
      // terminal). Closing the Interactive Console's input cannot be undone
      // short of restarting it, and Ctrl-D also deletes forwards on a Mac.
      spawnStatus() === "running" &&
      value() === ""
    ) {
      event.preventDefault();
      void closeStdin();
    }
  };

  return (
    <Show when={stdinRunning()}>
      <span class="sp-output__stdin" classList={{ "is-inline": props.inline === true }}>
        <Show when={!props.inline}>
          <span class="sp-output__prompt mono" aria-hidden="true">
            ›
          </span>
        </Show>
        <input
          ref={(el) => (input = el)}
          class="sp-output__stdin-input mono"
          type="text"
          spellcheck={false}
          autocomplete="off"
          placeholder={
            props.inline
              ? "Type your answer, then press Enter"
              : "Type here to send input to your program"
          }
          value={value()}
          onInput={(event) => setValue(event.currentTarget.value)}
          onKeyDown={onKeyDown}
          aria-label={props.inline ? "Answer the program" : "Program input"}
        />
      </span>
    </Show>
  );
}
