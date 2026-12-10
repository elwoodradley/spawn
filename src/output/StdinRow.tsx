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
import { closeStdin, spawnStatus, stdinFocusTick, writeStdin } from "../spawn/controller";

/** Shared by the inline and end-of-output forms, so a half-typed answer
 *  survives the switch between them. */
const [value, setValue] = createSignal("");

export const stdinRunning = () => spawnStatus() === "running" || poolStatus() === "busy";

export default function StdinRow(props: { inline?: boolean }) {
  let input: HTMLInputElement | undefined;

  createEffect(
    on(stdinFocusTick, (tick) => {
      if (tick > 0) input?.focus();
    }),
  );

  // A question just appeared: put the cursor in the answer, unless the
  // student is busy typing code.
  onMount(() => {
    if (!props.inline) return;
    const active = document.activeElement;
    if (!active?.closest(".cm-editor")) input?.focus();
  });

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      const text = value();
      setValue("");
      void writeStdin(text);
    } else if (event.key === "d" && event.ctrlKey && !event.shiftKey && !event.altKey) {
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
