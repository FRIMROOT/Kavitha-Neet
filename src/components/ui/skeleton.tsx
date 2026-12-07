import * as React from "react";
import { cn } from "@/lib/utilities/cn";

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse rounded-[16px] bg-secondary/60 dark:bg-secondary/35", className)}
      {...props}
    />
  );
}
