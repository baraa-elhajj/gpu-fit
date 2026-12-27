import { lazy, Suspense, useEffect } from "react";
import { api, RequestFailure } from "./api.js";
import { Checker } from "./Checker.js";
import { useCheck } from "./motion.js";
import { stateFromUrl, urlFromState } from "./state.js";

// Board states with fixed data, in development only: `/?fixture`.
const Preview = import.meta.env.DEV ? lazy(() => import("./preview/Preview.js")) : null;

export function App() {
  if (Preview && new URLSearchParams(location.search).has("fixture")) {
    return (
      <Suspense>
        <Preview />
      </Suspense>
    );
  }
  return <LiveApp />;
}

/** The check with live data: the URL restores it, the server answers it, and every verdict runs here. */
function LiveApp() {
  const [state, dispatch] = useCheck(stateFromUrl(location.search));

  // Hardware and the GPU list load once. Hardware loads again when the window regains focus,
  // since other apps may have freed or taken VRAM.
  useEffect(() => {
    const readHardware = () => api.hardware().then((info) => dispatch({ type: "hardwareLoaded", info }), ignore);
    readHardware();
    // Without the list, a picked card in the URL falls back to this computer.
    api.gpus().then(
      (gpus) => dispatch({ type: "gpusLoaded", gpus }),
      () => dispatch({ type: "gpusLoaded", gpus: [] }),
    );
    window.addEventListener("focus", readHardware);
    return () => window.removeEventListener("focus", readHardware);
  }, []);

  const reading = state.model.status === "reading" ? state.model.repo : undefined;
  useEffect(() => {
    if (!reading) return;
    const controller = new AbortController();
    api.model(reading, controller.signal).then(
      (model) => dispatch({ type: "modelLoaded", model }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        dispatch({ type: "modelFailed", repo: reading, failure: error instanceof RequestFailure ? error : new RequestFailure("unknown") });
      },
    );
    return () => controller.abort();
  }, [reading]);

  // The URL follows the check, so reloading or a bookmark restores it. Replacing, not pushing,
  // keeps slider moves out of the history.
  const url = urlFromState(state);
  useEffect(() => {
    if (url !== location.search) history.replaceState(history.state, "", url || location.pathname);
  }, [url]);

  return <Checker state={state} dispatch={dispatch} />;
}

function ignore() {}
