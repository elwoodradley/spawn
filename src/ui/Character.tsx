/**
 * The SPAWN character: the app icon with a face. The icon is a circle with a
 * smaller circle budding off it; here the big circle is a body, the small
 * one an eye, and a pupil and a mouth say how the last run went.
 *
 * Two flat colours, both from the theme: the body in the accent colour and
 * the face in the colour of the surface behind it (override with
 * `--sp-character-ink` on a parent when that surface is not a panel).
 * Movement is small and stops for people who ask their system for less.
 */
import { Match, Switch } from "solid-js";

import type { Tone } from "../spawn/output";
import "./Character.css";

export type CharacterState = "idle" | "running" | "ok" | "error";

/** How a finished run's closing line maps to a face. A stopped run is calm. */
export function characterForTone(tone: Tone): CharacterState {
  if (tone === "ok") return "ok";
  if (tone === "error") return "error";
  return "idle";
}

/** The face for the run in progress or the last one. */
export function characterForRun(
  running: boolean,
  outcome: "none" | "ok" | "croak" | "stopped",
): CharacterState {
  if (running) return "running";
  if (outcome === "ok") return "ok";
  if (outcome === "croak") return "error";
  return "idle";
}

const LABELS: Record<CharacterState, string> = {
  idle: "Ready",
  running: "Running",
  ok: "Finished",
  error: "There was an error",
};

export default function Character(props: {
  state: CharacterState;
  /** Height in pixels; the width follows. */
  size?: number;
  /** No movement: for copies that stay in the output's history. */
  still?: boolean;
  /** Decorative copies next to text that already says the same thing. */
  decorative?: boolean;
}) {
  const size = () => props.size ?? 32;
  const wide = () => props.state === "error";
  return (
    <svg
      class={`sp-character is-${props.state}`}
      classList={{ "is-still": props.still === true }}
      viewBox="18 26 112 88"
      height={size()}
      width={(size() * 112) / 88}
      role={props.decorative ? undefined : "img"}
      aria-hidden={props.decorative ? "true" : undefined}
      aria-label={props.decorative ? undefined : LABELS[props.state]}
    >
      <g class="sp-character__all">
        <circle class="sp-character__body" cx="58" cy="74" r="36" />
        {/* An error widens the eye a little. */}
        <circle class="sp-character__ink" cx="98" cy={wide() ? 56 : 58} r={wide() ? 27 : 25} />
        <circle class="sp-character__body" cx="98" cy={wide() ? 56 : 58} r={wide() ? 22 : 20} />
        <Switch>
          <Match when={props.state === "idle"}>
            <circle class="sp-character__ink sp-character__pupil" cx="101" cy="58" r="7.5" />
            <path class="sp-character__line" d="M44 86 Q57 95 70 87" />
          </Match>
          <Match when={props.state === "running"}>
            {/* The pupil becomes a text cursor while a program runs. */}
            <rect
              class="sp-character__ink sp-character__cursor"
              x="97"
              y="47"
              width="6"
              height="22"
              rx="3"
            />
            <path class="sp-character__line" d="M46 88 L68 88" />
          </Match>
          <Match when={props.state === "ok"}>
            <path class="sp-character__line is-thick" d="M88 61 Q98 49 108 61" />
            <path class="sp-character__line" d="M42 82 Q57 100 72 84" />
          </Match>
          <Match when={props.state === "error"}>
            <circle class="sp-character__ink" cx="100" cy="56" r="4.5" />
            {/* An exclamation mark for a mouth: "look here", not "you failed". */}
            <rect class="sp-character__ink" x="53" y="72" width="7" height="17" rx="3.5" />
            <circle class="sp-character__ink" cx="56.5" cy="97" r="4" />
          </Match>
        </Switch>
      </g>
    </svg>
  );
}
