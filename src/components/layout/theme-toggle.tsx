"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

const subscribe = () => () => {};

export function ThemeToggle({ onThemeChange }: { onThemeChange?: (theme: "light" | "dark" | "system") => void }) {
  const { theme, setTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );

  if (!mounted) {
    return (
      <Button variant="outline" size="icon" aria-label="Theme switcher" disabled>
        <Sun className="h-4 w-4" />
      </Button>
    );
  }

  const order: Array<"light" | "dark" | "system"> = ["light", "dark", "system"];
  const current = (theme as "light" | "dark" | "system") || "system";
  const next = order[(order.indexOf(current) + 1) % order.length];

  const handleClick = () => {
    setTheme(next);
    onThemeChange?.(next);
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleClick}
      aria-label={`Theme: ${current}. Click to switch to ${next}`}
      title={`Theme: ${current}`}
      className="gap-1.5"
    >
      {current === "light" && <Sun className="h-4 w-4 text-warning" />}
      {current === "dark" && <Moon className="h-4 w-4 text-primary" />}
      {current === "system" && <Monitor className="h-4 w-4 text-primary" />}
      <span className="hidden sm:inline capitalize">{current}</span>
    </Button>
  );
}
