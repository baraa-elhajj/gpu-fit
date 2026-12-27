import type { Dispatch, ReactNode } from "react";
import { modelName } from "../shared/model.js";
import type { Hardware } from "../shared/types.js";
import { verdict, type Verdict } from "../shared/verdict.js";
import { boardLayout } from "./board/layout.js";
import { ContextControl } from "./controls/ContextControl.js";
import { GpuField, HardwarePicker } from "./controls/GpuField.js";
import { ModelField } from "./controls/ModelField.js";
import { QuantControl } from "./controls/QuantControl.js";
import { answerText, failureMessage, NO_GPU, vramBusy } from "./copy.js";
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
  if (!isLoaded(state) || !state.info) return <div style={stateColors("idle")} className="h-screen bg-mask" />;

  const hardware = chosenHardware(state);
  const check = chosenCheck(state);
  const result = hardware && check && verdict(hardware, check.file.bytes, check.context.bytes);
  const repo = modelRepo(state);
  const model = state.model.status === "ready" ? state.model.model : undefined;
  const name = model?.name ?? (repo && modelName(repo));
  const { answer, detail } = screenText(state, hardware, result);
  const picker = { info: state.info, gpus: state.gpus, choice: state.choice, ram: state.ram, dispatch };

  const failure = state.model.status === "failed" ? state.model.failure : undefined;
  const retry = failure && repo && RETRY.has(failure.code) && (
    <>
      {" "}
      <button
        type="button"
        onClick={() => dispatch({ type: "readModel", repo })}
        className="rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-silk"
      >
        Try again
      </button>
    </>
  );

  return (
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
      detail={
        <>
          {detail}
          {retry}
        </>
      }
      notice={hardware && result && busyVram(hardware, result)}
      legend={check && { weights: check.file.bytes, context: check.context.bytes, tokens: check.context.tokens }}
      board={
        hardware && {
          hardware,
          layout: boardLayout(hardware, check?.file.bytes, check?.context.bytes),
          label: boardLabel(hardware, name, check && `${answer} ${detail}`),
          fillIn,
          sweep: state.model.status === "reading",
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
  );
}

/** The answer and detail: the verdict, or the PRD's message when there's nothing to check. Errors keep the idle answer. */
function screenText(state: State, hardware: Hardware | undefined, result: Verdict | undefined): { answer: string; detail: string } {
  const idle = { answer: "Which model?", detail: "Search Hugging Face by name." };
  if (!hardware) return { ...idle, detail: NO_GPU };
  if (state.model.status === "failed") return { ...idle, detail: failureMessage(state.model.failure.code, state.model.failure.retryAfter) };
  return answerText(hardware, result ?? (state.model.status === "reading" ? "reading" : "idle"));
}

/** Yes on this computer's NVIDIA card, but other apps hold VRAM the model needs. */
function busyVram(hardware: Hardware, result: Verdict): string | undefined {
  if (hardware.kind !== "nvidia" || hardware.source !== "detected" || result.answer !== "yes") return undefined;
  const used = hardware.vramUsed ?? 0;
  return result.need > hardware.vram - used ? vramBusy(used) : undefined;
}

function boardLabel(hardware: Hardware, name: string | undefined, outcome: string | undefined): string {
  const memory = hardware.kind === "nvidia" ? "VRAM" : "unified memory";
  if (!name || !outcome) return `Circuit board with the ${hardware.name}'s ${memory} drawn as empty chips.`;
  return `Circuit board showing ${name} in the ${hardware.name}'s ${memory}: ${outcome}`;
}
