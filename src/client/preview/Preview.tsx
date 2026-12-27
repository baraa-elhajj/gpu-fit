import { useReducer } from "react";
import { Checker } from "../Checker.js";
import { reducer, type State } from "../state.js";
import { fixtures, type FixtureName } from "./fixtures.js";

/**
 * Dev only: `/?fixture=nvidia-slow` shows one state with fixed data, and `/?fixture` lists them.
 * The controls work, but nothing is fetched: picking a model stays on Reading.
 */
export default function Preview() {
  const name = new URLSearchParams(location.search).get("fixture");
  if (name && name in fixtures) return <Fixture initial={fixtures[name as FixtureName]} />;
  return (
    <main className="p-10 text-lg">
      <h1 className="mb-4 text-2xl font-bold">Screen states</h1>
      <ul className="space-y-1">
        {Object.keys(fixtures).map((fixture) => (
          <li key={fixture}>
            <a className="underline" href={`?fixture=${fixture}`}>
              {fixture}
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}

function Fixture({ initial }: { initial: State }) {
  const [state, dispatch] = useReducer(reducer, initial);
  return <Checker state={state} dispatch={dispatch} />;
}
