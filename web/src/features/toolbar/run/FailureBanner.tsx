import { Icon } from "@/ui/Icon";
import { Alert02Icon, Cancel01Icon } from "@hugeicons/core-free-icons";

/** Why a run failed. The text opens the log. */
export function FailureBanner(props: {
  text: string;
  onOpenLog: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      role="alert"
      class="flex items-start gap-1.5 rounded-lg bg-destructive/10 p-2 text-[11px] text-destructive"
    >
      <Icon
        icon={Alert02Icon}
        size={13}
        strokeWidth={1.75}
        class="size-[13px] shrink-0"
      />
      <button
        type="button"
        class="line-clamp-6 min-w-0 flex-1 text-left [overflow-wrap:anywhere] outline-none focus-visible:underline"
        onClick={() => props.onOpenLog()}
      >
        {props.text}
      </button>
      <button
        type="button"
        aria-label="Dismiss"
        title="Dismiss"
        class="shrink-0 rounded p-0.5 text-muted-foreground outline-none hover:bg-foreground/10 focus-visible:bg-foreground/10"
        onClick={() => props.onDismiss()}
      >
        <Icon icon={Cancel01Icon} size={11} strokeWidth={2} />
      </button>
    </div>
  );
}
