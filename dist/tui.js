// @bun
// src/tui.tsx
import { createComponent as _$createComponent } from "@opentui/solid";
import { insert as _$insert } from "@opentui/solid";
import { createElement as _$createElement } from "@opentui/solid";
import { Plugin } from "@opencode/plugin/tui";
import { createEffect } from "solid-js";
import { createStore } from "solid-js/store";

// src/mode/Rpc.ts
var directoryProperty = {
  type: "string",
  description: "Absolute directory whose mode is read or set (a session or location directory)."
};
var statusSchema = {
  type: "object",
  properties: {
    directory: { type: "string" },
    enabled: { type: "boolean" },
    source: { type: "string" }
  },
  required: ["directory", "enabled"],
  additionalProperties: false
};
var failureData = {
  type: "object",
  properties: { reason: { type: "string" } },
  required: ["reason"]
};
var HarnessModeRpc = {
  id: "opencode.effect-harness.mode",
  methods: {
    status: {
      input: {
        type: "object",
        properties: { directory: directoryProperty },
        required: ["directory"],
        additionalProperties: false
      },
      output: statusSchema,
      errors: { invalid_request: failureData }
    },
    toggle: {
      input: {
        type: "object",
        properties: {
          directory: directoryProperty,
          enabled: { type: "boolean", description: "Target state; omit to flip the effective state." }
        },
        required: ["directory"],
        additionalProperties: false
      },
      output: statusSchema,
      errors: { invalid_request: failureData, persistence_failed: failureData }
    }
  },
  events: { changed: { schema: statusSchema } }
};

// src/mode/View.ts
var isModeStatus = (value) => typeof value === "object" && value !== null && typeof Reflect.get(value, "directory") === "string" && typeof Reflect.get(value, "enabled") === "boolean";
var labelOf = (status) => status.enabled ? "active" : "disabled";
var FOOTER = {
  active: "\u25CF harness active",
  disabled: "\u25CB harness disabled",
  unknown: "\u25CC harness \u2026"
};
var footerText = (label) => FOOTER[label];
var toggleMessage = (status) => {
  const state = status.enabled ? "enabled" : "disabled";
  const inherited = status.source !== undefined && status.source !== status.directory ? ` (setting at ${status.source})` : "";
  return `Harness ${state} for ${status.directory}${inherited}`;
};
var directoryFor = (...candidates) => candidates.find((c) => typeof c === "string" && c.length > 0) ?? "";
var describe = (error) => {
  const message = typeof error === "object" && error !== null ? Reflect.get(error, "message") : undefined;
  return typeof message === "string" && message.length > 0 ? message : String(error);
};
var refreshLabel = (client, directory) => client.status({ directory }).then((answer) => isModeStatus(answer) ? labelOf(answer) : "unknown", () => "unknown");
var toggleMode = (client, directory) => client.toggle({ directory }).then((answer) => isModeStatus(answer) ? { label: labelOf(answer), message: toggleMessage(answer), variant: "success" } : { label: "unknown", message: "Harness toggle: unexpected server answer", variant: "error" }, (error) => ({
  label: "unknown",
  message: `Harness toggle unavailable: ${describe(error)}`,
  variant: "error"
}));

// src/tui.tsx
var tui_default = Plugin.define({
  id: "opencode.effect-harness",
  setup(context) {
    const mode = context.client.rpc(HarnessModeRpc);
    const [labels, setLabels] = createStore({});
    const refresh = (directory) => refreshLabel(mode, directory).then((label) => setLabels(directory, label));
    const currentDirectory = (sessionID) => directoryFor(sessionID === undefined ? undefined : context.data.session.get(sessionID)?.location.directory, context.location?.directory, context.data.location.default().directory);
    const offChanged = mode.events.on("changed", () => {
      Object.keys(labels).forEach((directory) => void refresh(directory));
    });
    function AppExtensions() {
      context.keymap.layer(() => ({
        mode: "global",
        priority: 10,
        commands: [{
          id: "harness.toggle",
          title: "Toggle Harness",
          group: "Harness",
          description: "Enable/disable the effect harness for this directory and its subdirectories.",
          palette: true,
          run: async () => {
            const route = context.ui.router.current();
            const directory = currentDirectory(route.type === "session" ? route.sessionID : undefined);
            if (directory.length === 0) {
              context.ui.toast.show({
                title: "Harness",
                message: "No directory to toggle.",
                variant: "error"
              });
              return;
            }
            const outcome = await toggleMode(mode, directory);
            if (outcome.label !== "unknown")
              setLabels(directory, outcome.label);
            context.ui.toast.show({
              title: "Harness",
              message: outcome.message,
              variant: outcome.variant
            });
          }
        }, {
          id: "harness.verify",
          title: "Verify",
          group: "Harness",
          description: "Run deterministic checks + pattern scan (effect_harness_verify).",
          palette: true,
          run: () => {
            context.ui.toast.show({
              title: "Harness",
              message: "Run effect_harness_verify, or see .effect-harness/reports/ for the last report.",
              variant: "info"
            });
          }
        }, {
          id: "harness.benchmark",
          title: "Benchmark",
          group: "Harness",
          description: "Benchmark store: .effect-harness/benchmark.sqlite (effect_harness_compound).",
          palette: true,
          run: () => {
            context.ui.toast.show({
              title: "Harness",
              message: "Benchmark store: .effect-harness/benchmark.sqlite \u2014 use effect_harness_compound.",
              variant: "info"
            });
          }
        }]
      }));
      return [];
    }
    function Footer(props) {
      const directory = () => currentDirectory(props.slot.sessionID);
      createEffect(() => {
        const current = directory();
        if (current.length > 0 && labels[current] === undefined)
          refresh(current);
      });
      return (() => {
        var _el$ = _$createElement("text");
        _$insert(_el$, () => footerText(labels[directory()] ?? "unknown"));
        return _el$;
      })();
    }
    const removeApp = context.ui.slot({
      append: "app",
      render: AppExtensions
    });
    const removeStatus = context.ui.slot({
      append: "prompt.footer.status",
      render: (input) => _$createComponent(Footer, {
        slot: input
      })
    });
    return () => {
      offChanged();
      removeStatus();
      removeApp();
    };
  }
});
export {
  tui_default as default
};
