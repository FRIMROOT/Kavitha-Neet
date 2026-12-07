import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utilities/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[14px] text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 cursor-pointer active:scale-[0.98]",
  {
    variants: {
      variant: {
        default:
          "bg-gradient-to-r from-[#6C44D9] to-[#9671F6] text-white shadow-[0_10px_24px_-8px_rgba(108,68,217,0.65)] hover:brightness-110 hover:-translate-y-0.5",
        secondary:
          "bg-secondary text-foreground hover:bg-[#cbb6ff] dark:hover:bg-[#493377]",
        outline:
          "border border-border bg-card/85 text-foreground hover:bg-secondary/45 hover:border-primary/40",
        ghost: "text-foreground hover:bg-secondary/45",
        destructive:
          "bg-error text-white shadow-[0_8px_18px_-6px_rgba(220,38,38,0.45)] hover:brightness-110",
        success:
          "bg-success text-white shadow-[0_8px_18px_-6px_rgba(22,163,74,0.45)] hover:brightness-110",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8 rounded-[12px] px-3 text-xs",
        lg: "h-12 rounded-[16px] px-6 text-base",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";
