import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function PageHeader({
  badge,
  title,
  description,
  actions,
}: {
  badge?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-1">
      <div className="space-y-1.5">
        {badge && <Badge variant="default">{badge}</Badge>}
        <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          {title}
        </h1>
        {description && <p className="text-sm text-muted max-w-2xl leading-relaxed">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <Card glass className="p-10 text-center flex flex-col items-center justify-center gap-3">
      <div className="h-12 w-12 rounded-[16px] bg-primary/12 text-primary flex items-center justify-center">
        {icon}
      </div>
      <div className="space-y-1 max-w-md">
        <h3 className="font-heading text-base font-semibold text-foreground">{title}</h3>
        <p className="text-xs sm:text-sm text-muted leading-relaxed">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </Card>
  );
}

export function BentoSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading content">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
        <Skeleton className="h-40 md:col-span-8 rounded-[24px]" />
        <Skeleton className="h-40 md:col-span-4 rounded-[24px]" />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <Skeleton className="h-36 rounded-[24px]" />
          <Skeleton className="h-36 rounded-[24px]" />
          <Skeleton className="h-36 rounded-[24px]" />
        </div>
      ))}
    </div>
  );
}
