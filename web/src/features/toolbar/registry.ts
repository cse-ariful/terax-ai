import type { WorkspaceEnv } from "@/core/commands";
import { IS_MAC } from "@/core/platform";
import { type Component, lazy } from "solid-js";

export type ToolbarContext = {
  folder?: string | null;
  workspace?: WorkspaceEnv;
};

export type ToolbarExtension = {
  id: string;
  available: () => boolean;
  component: Component<ToolbarContext>;
};

export const toolbarExtensions: readonly ToolbarExtension[] = [
  {
    id: "run",
    available: () => IS_MAC,
    component: lazy(() => import("@/features/toolbar/run/RunControls"), {
      export: "RunControls",
    }),
  },
  {
    id: "commands",
    available: () => true,
    component: lazy(
      () => import("@/features/toolbar/commands/CommandControls"),
      { export: "CommandControls" },
    ),
  },
];
