import * as React from "react";
import { cn } from "@/lib/utilities/cn";

export function Card({
  className,
  glass = false,
  variant,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  glass?: boolean;
  variant?: "default" | "glass" | "neu" | "aurora";
}) {
  const resolved = variant ?? (glass ? "glass" : "default");
  return (
    <div
      className={cn(
        "rounded-[24px] transition-all duration-200",
        resolved === "glass" && "glass-surface",
        resolved === "neu" && "neu-surface",
        resolved === "aurora" && "aurora-hero border border-white/15",
        resolved === "default" && "soft-card",
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1.5 p-6 pb-3", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn("font-heading text-lg font-semibold tracking-tight text-foreground", className)}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-sm text-muted leading-relaxed", className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-6 pt-2", className)} {...props} />;
}
