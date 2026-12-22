import {
  type ToolbarContext,
  toolbarExtensions,
} from "@/features/toolbar/registry";
import { For, Loading } from "solid-js";

export function ToolbarSlot(props: ToolbarContext) {
  return (
    <For each={toolbarExtensions.filter((extension) => extension.available())}>
      {(extension) => (
        <Loading>
          <extension.component
            folder={props.folder}
            workspace={props.workspace}
          />
        </Loading>
      )}
    </For>
  );
}
