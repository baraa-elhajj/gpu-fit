# GPU Fit

Can this GPU run this model? Pick a GGUF model from Hugging Face, and GPU Fit answers **Yes**, **Slow** or **No**. It also shows how the model fills your GPU's memory. It detects your GPU, or you can pick another one from a list.

It runs on your computer and only connects to huggingface.co

## Requirements

- Node.js 22.12 or newer
- npm 10 or newer. npm 9 can't install the project because of the `overrides` in `package.json`.
- An NVIDIA GPU with `nvidia-smi`, or an Apple Silicon Mac, for GPU Fit to detect your GPU. Without one, pick a GPU from the list.

## Run locally

```sh
git clone https://github.com/baraa-elhajj/gpu-fit.git
cd gpu-fit
npm install
npm start
```

`npm start` builds the app, serves it at http://127.0.0.1:4747 and opens your browser. If port 4747 is busy, it uses a free port instead.

Some models (Llama and Gemma, for example) need a Hugging Face login. To check them, start GPU Fit with your token:

```sh
HF_TOKEN=hf_xxx npm start
```

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the server on port 4747 and Vite on http://127.0.0.1:5173, both reloading on change |
| `npm test` | Runs the unit tests (Vitest), with no network access |
| `npm run test:e2e` | Runs the browser tests (Playwright) in your installed Google Chrome |
| `npm run typecheck` | Type-checks the server, client and browser tests |
| `npm run check -- <repo> <quant> [context]` | Prints the estimate for one model in the terminal, e.g. `npm run check -- unsloth/Qwen3-32B-GGUF Q4_K_M 32K` |
