import { Screen } from "../Screen.js";
import { fixtures, type FixtureName } from "./fixtures.js";

/** Dev only: `/?fixture=nvidia-slow` shows one board state with fixed data. `/?fixture` lists them. */
export default function Preview() {
  const name = new URLSearchParams(location.search).get("fixture");
  if (name && name in fixtures) return <Screen {...fixtures[name as FixtureName]} />;
  return (
    <main className="p-10 text-lg">
      <h1 className="mb-4 text-2xl font-bold">Board states</h1>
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
