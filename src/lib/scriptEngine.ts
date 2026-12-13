import { newQuickJSWASMModuleFromVariant, newVariant, type QuickJSWASMModule } from "quickjs-emscripten-core";
import releaseSync from "@jitl/quickjs-wasmfile-release-sync";
import wasmUrl from "@jitl/quickjs-wasmfile-release-sync/wasm?url";
import { runScript, type ScriptInput, type ScriptResult } from "./scriptRuntime";

let module: Promise<QuickJSWASMModule> | null = null;
const load = () => (module ??= newQuickJSWASMModuleFromVariant(newVariant(releaseSync, { wasmLocation: wasmUrl })));

/** Run a user script. Empty scripts are skipped without loading the engine. */
export async function execute(code: string, input: ScriptInput): Promise<ScriptResult> {
  return runScript(await load(), code, input);
}

/** The loaded sandbox, for callers that run several snippets in a row. */
export const engine = load;
