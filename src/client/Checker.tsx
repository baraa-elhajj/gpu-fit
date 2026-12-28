import { useEffect, useRef, useState, type Dispatch } from "react";
import { modelName } from "../shared/model.js";
import type { Hardware } from "../shared/types.js";
import { verdict, type Verdict } from "../shared/verdict.js";
import { AlertDialog, type Alert } from "./AlertDialog.js";
import type { LinkStatus } from "./board/Board.js";
import { boardLayout } from "./board/layout.js";
import { ContextControl } from "./controls/ContextControl.js";
import { HardwarePicker } from "./controls/HardwarePicker.js";
import { ModelCard } from "./controls/ModelCard.js";
import { ModelSearch } from "./controls/ModelSearch.js";
import { PickerDialog } from "./controls/PickerDialog.js";
import { QuantControl } from "./controls/QuantControl.js";
import { ALERT_TITLES, answerText, CHOOSE_MODEL, failureMessage, hardwareLabel, NO_GPU, PICKER_TITLES, questionText, vramBusy } from "./copy.js";
import { useJustChanged } from "./motion.js";
import { Screen } from "./Screen.js";
import { stateColors } from "./theme.js";
import { chosenCheck, chosenHardware, isLoaded, modelRepo, type Action, type State } from "./state.js";

/** Failures worth a Try again button: the others need a different repo or a wait. */
const RETRY = new Set(["offline", "unknown"]);

/** The open picker: the GPU list, or the model search with the name's cursor at the end or the name selected. */
type Picker = { kind: "gpu" } | { kind: "model"; select: "end" | "all" };

/**
 * The whole check, drawn from the state. Every verdict here runs in the browser, so changing
 * hardware, quantization or context sends no request. The live app and the dev preview both use it.
 */
export function Checker({ state, dispatch }: { state: State; dispatch: Dispatch<Action> }) {
  // A model just loaded: its chips fill in order. Changing the file or context fills them at once.
  const fillIn = useJustChanged(state.model.status === "ready" ? state.model.model.repo : undefined, 600);
  // The keys of the warnings and errors closed so far: each one shows once.
  const [dismissed, setDismissed] = useState<unknown[]>([]);
  const [picker, setPicker] = useState<Picker>();
  const card = useRef<HTMLButtonElement>(null);

  // `/` opens the model search from anywhere, with the name selected so typing replaces it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key !== "/" || target.closest("input, textarea, select, [contenteditable], dialog")) return;
      event.preventDefault();
      setPicker({ kind: "model", select: "all" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!isLoaded(state) || !state.info) return <div style={stateColors("idle")} className="h-screen bg-mask" />;

  const hardware = chosenHardware(state);
  const check = chosenCheck(state);
  const result = hardware && check && verdict(hardware, check.file.bytes, check.context.bytes);
  const repo = modelRepo(state);
  const model = state.model.status === "ready" ? state.model.model : undefined;
  const name = model?.name ?? (repo && modelName(repo));
  const { answer, detail } = screenText(state, hardware, result);
  const hardwareList = { info: state.info, gpus: state.gpus, choice: state.choice, dispatch };
  const own = state.info.ram;
  const alert = screenAlert(state, hardware, result, dispatch);
  const shown = alert && !dismissed.includes(alert.key) ? alert : undefined;
  const closePicker = () => setPicker(undefined);
  const modelLabel = name ? `Model: ${name}` : CHOOSE_MODEL;
  // The wire from the model card: no model, a model being read, or the verdict.
  const link: LinkStatus = state.model.status === "reading" ? "reading" : (result?.answer ?? "none");

  return (
    <>
      <Screen
        state={result?.answer ?? "idle"}
        question={questionText(hardware, name)}
        card={<ModelCard cardRef={card} name={name} owner={repo?.split("/")[0]} label={modelLabel} onClick={() => setPicker({ kind: "model", select: "end" })} />}
        cardRef={card}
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
            gpu: {
              label: `GPU: ${hardwareLabel(hardware)}${hardware.source === "detected" ? ", this computer" : ""}`,
              onClick: () => setPicker({ kind: "gpu" }),
            },
            gpuNote: hardware.source === "detected" ? "This computer" : undefined,
            link: { status: link, plugged: name !== undefined },
          }
        }
        // No GPU found: the picker takes the board's place, under the message.
        noBoard={<HardwarePicker {...hardwareList} className="h-full max-h-[480px] w-full max-w-[480px] max-wide:h-[60vh]" />}
        controls={{
          quant: (
            <QuantControl
              key={model?.repo}
              files={model?.files}
              selected={state.file}
              verdictFor={(file) => hardware && check && verdict(hardware, file.bytes, check.context.bytes)}
              onChoose={(file) => dispatch({ type: "chooseFile", file })}
            />
          ),
          context: (
            <ContextControl
              stops={model?.context}
              selected={state.context}
              verdictFor={(stop) => hardware && check && verdict(hardware, check.file.bytes, stop.bytes)}
              onChoose={(context) => dispatch({ type: "chooseContext", context })}
            />
          ),
        }}
      />
      <PickerDialog open={picker?.kind === "gpu"} title={PICKER_TITLES.hardware} onClose={closePicker}>
        <HardwarePicker {...hardwareList} inDialog onDone={closePicker} className="min-h-0 flex-1 rounded-none" />
      </PickerDialog>
      <PickerDialog open={picker?.kind === "model"} title={PICKER_TITLES.model} onClose={closePicker}>
        <ModelSearch
          name={name}
          select={picker?.kind === "model" ? picker.select : "end"}
          onPick={(picked) => {
            closePicker();
            dispatch({ type: "readModel", repo: picked });
          }}
        />
      </PickerDialog>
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
