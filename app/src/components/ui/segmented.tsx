import type { ReactNode } from "react";
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export interface SegmentedItem<T extends string> {
  value: T;
  label: ReactNode;
  /** Shown as the item's title. */
  hint?: string;
}

/** One choice among a few, each a button in a grey track: the chosen one
 * stands out raised. `value` matching no item leaves none chosen. */
export function Segmented<T extends string>({
  items,
  value,
  onValueChange,
  className,
  "aria-label": ariaLabel,
}: {
  items: readonly SegmentedItem<T>[];
  value: T | null;
  onValueChange: (value: T) => void;
  className?: string;
  "aria-label": string;
}) {
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      aria-label={ariaLabel}
      value={value ?? ""}
      // Clicking the chosen item again would choose none: it stays chosen.
      onValueChange={(v) => {
        if (v !== "") onValueChange(v as T);
      }}
      className={cn(
        "inline-flex h-9 items-center rounded-md bg-muted p-0.5",
        className,
      )}
    >
      {items.map((item) => (
        <ToggleGroupPrimitive.Item
          key={item.value}
          value={item.value}
          title={item.hint}
          className="inline-flex h-full shrink-0 items-center justify-center rounded-sm px-3 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm max-sm:px-2"
        >
          {item.label}
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  );
}
