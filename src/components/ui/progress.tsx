import * as React from "react";
import { cn } from "@/lib/utilities/cn";

export function Progress({
  value,
  max = 100,
  className,
  barClassName,
}: {
  value: number;
  max?: number;
  className?: string;
  barClassName?: string;
}) {
  const pct = Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0));
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn(
        "h-2.5 w-full overflow-hidden rounded-full bg-secondary/70 dark:bg-secondary/40",
        className
      )}
    >
      <div
        className={cn(
          "h-full rounded-full bg-gradient-to-r from-[#6C44D9] to-[#9671F6] transition-all duration-300",
          barClassName
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
