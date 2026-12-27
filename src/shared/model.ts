/** "unsloth/Qwen3-32B-GGUF" becomes "Qwen3 32B". */
export function modelName(repo: string): string {
  return repo
    .slice(repo.indexOf("/") + 1)
    .replace(/-GGUF/gi, "")
    .replaceAll("-", " ")
    .trim();
}
