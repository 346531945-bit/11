import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "whitespace-nowrap inline-flex items-center rounded-sm px-2.5 py-0.5 text-xs font-medium",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground",
        secondary:
          "bg-secondary text-secondary-foreground",
        destructive:
          "bg-tag-red-bg text-tag-red-fg",
        outline:
          "border border-border text-foreground bg-transparent",
        success:
          "bg-tag-green-bg text-tag-green-fg",
        warning:
          "bg-tag-yellow-bg text-tag-yellow-fg",
        info:
          "bg-tag-blue-bg text-tag-blue-fg",
        muted:
          "bg-tag-gray-bg text-tag-gray-fg",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants }
