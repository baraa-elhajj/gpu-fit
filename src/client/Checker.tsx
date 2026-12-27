import { useState, type Dispatch } from "react";
import { modelName } from "../shared/model.js";
import type { Hardware } from "../shared/types.js";
import { verdict, type Verdict } from "../shared/verdict.js";
import { AlertDialog, type Alert } from "./AlertDialog.js";
import { boardLayout } from "./board/layout.js";
import { ContextControl } from "./controls/ContextControl.js";
import { GpuField, HardwarePicker } from "./controls/GpuField.js";
import { ModelField } from "./controls/ModelField.js";
import { QuantControl } from "./controls/QuantControl.js";
import { ALERT_TITLES, answerText, failureMessage, NO_GPU, vramBusy } from "./copy.js";
import { useJustChanged } from "./motion.js";
import { Screen } from "./Screen.js";
import { stateColors } from "./theme.js";
import { chosenCheck, chosenHardware, isLoaded, modelRepo, type Action, type State } from "./state.js";

/** Failures worth a Try again button: the others need a different repo or a wait. */
const RETRY = new Set(["offline", "unknown"]);

/**
 * The whole check, drawn from the state. Every verdict here runs in the browser, so changing
 * hardware, quantization or context sends no request. The live app and the dev preview both use it.
 */
export function Checker({ state, dispatch }: { state: State; dispatch: Dispatch<Action> }) {
  // A model just loaded: its chips fill in order. Changing the file or context fills them at once.
  const fillIn = useJustChanged(state.model.status === "ready" ? state.model.model.repo : undefined, 600);
  // The keys of the warnings and errors closed so far: each one shows once.
  const [dismissed, setDismissed] = useState<unknown[]>([]);
  if (!isLoaded(state) || !state.info) return <div style={stateColors("idle")} className="h-screen bg-mask" />;

  const hardware = chosenHardware(state);
  const check = chosenCheck(state);
  const result = hardware && check && verdict(hardware, check.file.bytes, check.context.bytes);
  const repo = modelRepo(state);
  const model = state.model.status === "ready" ? state.model.model : undefined;
  const name = model?.name ?? (repo && modelName(repo));
  const { answer, detail } = screenText(state, hardware, result);
  const picker = { info: state.info, gpus: state.gpus, choice: state.choice, dispatch };
  const own = state.info.ram;
  const alert = screenAlert(state, hardware, result, dispatch);
  const shown = alert && !dismissed.includes(alert.key) ? alert : undefined;

  return (
    <>
      <Screen
        state={result?.answer ?? "idle"}
        question={
          <>
            Can {hardware?.source === "detected" ? "my" : "the"}{" "}
            {hardware ? (
              <GpuField hardware={hardware} {...picker} />
            ) : (
              <span className="inline-block w-[7em] border-b-[3px] border-current align-baseline" aria-label="hardware to pick below" />
            )}{" "}
            run{" "}
            <ModelField name={name} autoFocus={hardware !== undefined} onPick={(picked) => dispatch({ type: "readModel", repo: picked })} />?
          </>
        }
        answer={answer}
        loading={hardware !== undefined && state.model.status === "reading"}
        detail={detail}
        legend={check && { weights: check.file.bytes, context: check.context.bytes, tokens: check.context.tokens }}
        board={
          hardware && {
            hardware,
            layout: boardLayout(hardware, check?.file.bytes, check?.context.bytes),
            label: boardLabel(hardware, name, check && `${answer} ${detail}`),
            fillIn,
            sweep: state.model.status === "reading",
            ram: hardware.kind === "nvidia" ? { bytes: hardware.ram, own, onChange: (ram) => dispatch({ type: "setRam", ram }) } : undefined,
          }
        }
        // No GPU found: the picker takes the board's place, under the message.
        noBoard={<HardwarePicker {...picker} className="h-full max-h-[480px] w-full max-w-[480px] max-wide:h-[60vh]" />}
        controls={
          <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start gap-5 max-wide:grid-cols-1 max-wide:gap-3">
            <QuantControl
              key={model?.repo}
              files={model?.files}
              selected={state.file}
              verdictFor={(file) => hardware && check && verdict(hardware, file.bytes, check.context.bytes)}
              onChoose={(file) => dispatch({ type: "chooseFile", file })}
            />
            <ContextControl
              stops={model?.context}
              selected={state.context}
              verdictFor={(stop) => hardware && check && verdict(hardware, check.file.bytes, stop.bytes)}
              onChoose={(context) => dispatch({ type: "chooseContext", context })}
            />
          </div>
        }
      />
      <AlertDialog alert={shown} onDismiss={() => shown && setDismissed((keys) => [...keys, shown.key])} />
    </>
  );
}

/** The answer and detail: the verdict, or the idle answer when there's nothing to check. Errors are in the dialog. */
function screenText(state: State, hardware: Hardware | undefined, result: Verdict | undefined): { answer: string; detail: string } {
  if (!hardware || state.model.status === "failed") return answerText(hardware, "idle");
  return answerText(hardware, result ?? (state.model.status === "reading" ? "reading" : "idle"));
}

/**
 * The warning or error for the dialog, with the key that marks it closed: no GPU found, a model that
 * couldn't be read (each failure is its own), or Yes with too much VRAM in use (once per model).
 */
function screenAlert(state: State, hardware: Hardware | undefined, result: Verdict | undefined, dispatch: Dispatch<Action>): (Alert & { key: unknown }) | undefined {
  if (!hardware) return { key: "no-gpu", tone: "warning", title: ALERT_TITLES.noGpu, message: NO_GPU };
  if (state.model.status === "failed") {
    const { repo, failure } = state.model;
    return {
      key: failure,
      tone: "error",
      title: ALERT_TITLES.failure,
      message: failureMessage(failure.code, failure.retryAfter),
      action: RETRY.has(failure.code) ? { label: "Try again", run: () => dispatch({ type: "readModel", repo }) } : undefined,
    };
  }
  const used = busyVram(hardware, result);
  if (used !== undefined && state.model.status === "ready") {
    return { key: `busy ${state.model.model.repo}`, tone: "warning", title: ALERT_TITLES.busy, message: vramBusy(used) };
  }
  return undefined;
}

/** Yes on this computer's NVIDIA card, but other apps hold VRAM the model needs: the bytes they use. */
function busyVram(hardware: Hardware, result: Verdict | undefined): number | undefined {
  if (hardware.kind !== "nvidia" || hardware.source !== "detected" || result?.answer !== "yes") return undefined;
  const used = hardware.vramUsed ?? 0;
  return result.need > hardware.vram - used ? used : undefined;
}

function boardLabel(hardware: Hardware, name: string | undefined, outcome: string | undefined): string {
  const memory = hardware.kind === "nvidia" ? "VRAM" : "unified memory";
  if (!name || !outcome) return `Circuit board with the ${hardware.name}'s ${memory} drawn as empty chips.`;
  return `Circuit board showing ${name} in the ${hardware.name}'s ${memory}: ${outcome}`;
}
