/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui";
import { createEffect } from "solid-js";
import { createStore } from "solid-js/store";

import { HarnessModeRpc } from "./mode/Rpc.ts";
import {
  directoryFor,
  footerText,
  refreshLabel,
  toggleMode,
  type ModeLabel,
} from "./mode/View.ts";

/**
 * TUI companion for opencode-effect-harness.
 *
 * V2 shape (matches azatakmyradov/opencode-plugins conventions):
 * server entry `src/index.ts` + TUI entry `src/tui.tsx`, each a
 * `Plugin.define`, built to `dist/index.js` + `dist/tui.js`.
 * The server entrypoint automatically enables this matching TUI entrypoint.
 *
 * The harness mode is owned by the server plugin (`ModeState`, per directory,
 * covering subdirectories). This side only asks for it and flips it through
 * `HarnessModeRpc`, so the toggle command, the footer, `harness_toggle` and
 * every hook read the same stored setting.
 */
export default Plugin.define({
  id: "opencode.effect-harness",
  setup(context: Plugin.Context) {
    const mode = context.client.rpc(HarnessModeRpc);
    /** Server answers per directory; a missing key means "not asked yet". */
    const [labels, setLabels] = createStore<Record<string, ModeLabel>>({});

    const refresh = (directory: string) =>
      refreshLabel(mode, directory).then((label) => setLabels(directory, label));

    /** Directory the TUI acts on: the open session's, else the TUI location's. */
    const currentDirectory = (sessionID?: string) =>
      directoryFor(
        sessionID === undefined ? undefined : context.data.session.get(sessionID)?.location.directory,
        context.location?.directory,
        context.data.location.default().directory,
      );

    // A change anywhere (tool, this TUI, another TUI) can affect any shown
    // directory — a parent setting covers its subtree — so re-ask for each.
    const offChanged = mode.events.on("changed", () => {
      Object.keys(labels).forEach((directory) => void refresh(directory));
    });

    function AppExtensions() {
      context.keymap.layer(() => ({
        mode: "global",
        priority: 10,
        commands: [
          {
            id: "harness.toggle",
            title: "Toggle Harness",
            group: "Harness",
            description: "Enable/disable the effect harness for this directory and its subdirectories.",
            palette: true,
            run: async () => {
              const route = context.ui.router.current();
              const directory = currentDirectory(route.type === "session" ? route.sessionID : undefined);
              if (directory.length === 0) {
                context.ui.toast.show({ title: "Harness", message: "No directory to toggle.", variant: "error" });
                return;
              }
              const outcome = await toggleMode(mode, directory);
              if (outcome.label !== "unknown") setLabels(directory, outcome.label);
              context.ui.toast.show({ title: "Harness", message: outcome.message, variant: outcome.variant });
            },
          },
          {
            id: "harness.verify",
            title: "Verify",
            group: "Harness",
            description: "Run deterministic checks + pattern scan (effect_harness_verify).",
            palette: true,
            run: () => {
              context.ui.toast.show({
                title: "Harness",
                message: "Run effect_harness_verify, or see .effect-harness/reports/ for the last report.",
                variant: "info",
              });
            },
          },
          {
            id: "harness.benchmark",
            title: "Benchmark",
            group: "Harness",
            description: "Benchmark store: .effect-harness/benchmark.sqlite (effect_harness_compound).",
            palette: true,
            run: () => {
              context.ui.toast.show({
                title: "Harness",
                message: "Benchmark store: .effect-harness/benchmark.sqlite — use effect_harness_compound.",
                variant: "info",
              });
            },
          },
        ],
      }));
      return <></>;
    }

    /** `slot` is the reactive `prompt.footer.status` input (it carries the open session, if any). */
    function Footer(props: { readonly slot: { readonly sessionID?: string } }) {
      const directory = () => currentDirectory(props.slot.sessionID);
      createEffect(() => {
        const current = directory();
        if (current.length > 0 && labels[current] === undefined) void refresh(current);
      });
      return <text>{footerText(labels[directory()] ?? "unknown")}</text>;
    }

    const removeApp = context.ui.slot({ append: "app", render: AppExtensions });
    const removeStatus = context.ui.slot({
      append: "prompt.footer.status",
      render: (input) => <Footer slot={input} />,
    });

    return () => {
      offChanged();
      removeStatus();
      removeApp();
    };
  },
});
