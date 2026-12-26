import { lazy, Suspense } from "react";

// The board states with fixed data, in development only. M4 adds the real app.
const Preview = import.meta.env.DEV ? lazy(() => import("./preview/Preview.js")) : null;

export function App() {
  if (Preview && new URLSearchParams(location.search).has("fixture")) {
    return (
      <Suspense>
        <Preview />
      </Suspense>
    );
  }
  return (
    <main className="px-14 py-11">
      <h1 className="text-[74px] leading-none font-extrabold font-stretch-125%">Which model?</h1>
      <p className="mt-2 text-2xl font-medium">Search Hugging Face by name.</p>
    </main>
  );
}
