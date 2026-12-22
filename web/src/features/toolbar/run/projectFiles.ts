import { commands, type WorkspaceEnv } from "@/core/commands";
import type { ProjectFiles } from "@/features/toolbar/run/runner";

export function projectFiles(workspace?: WorkspaceEnv): ProjectFiles {
  const env = workspace ?? null;
  return {
    async list(dir) {
      const entries = await commands.fsReadDir(dir, false, false, env);
      return entries.map((entry) => entry.name);
    },
    async read(path) {
      try {
        const file = await commands.fsReadFile(path, env, false);
        return file.kind === "text" ? file.content : null;
      } catch {
        return null;
      }
    },
  };
}
