import { cn } from "@/lib/utils";

/** A stone's colour as a small circle; a draw's as half of each. */
export function Stone({
  color,
  className,
}: {
  color: "black" | "white" | "draw";
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-3 shrink-0 rounded-full border border-foreground/70",
        color === "black" && "bg-foreground/80",
        color === "draw" &&
          "bg-[linear-gradient(90deg,color-mix(in_oklab,var(--foreground)_80%,transparent)_50%,transparent_50%)]",
        className,
      )}
    />
  );
}
