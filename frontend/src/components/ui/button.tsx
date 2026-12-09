import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full text-sm font-bold transition-colors disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-navy-900 text-white hover:bg-navy-800",
        secondary: "bg-stone-100 text-navy-900 hover:bg-navy-100",
        ghost: "bg-transparent text-navy-900 hover:bg-ivory",
        highlight: "bg-gold-500 text-navy-900 hover:bg-gold-100",
        outline:
          "border border-line-strong bg-white text-navy-900 hover:bg-ivory",
        destructive: "bg-danger-700 text-white hover:bg-danger-700/90",
        link: "text-gold-700 underline underline-offset-4 hover:text-gold-800",
      },
      size: {
        default: "min-h-11 px-5 py-2",
        sm: "min-h-11 px-3 py-2 text-xs md:min-h-9",
        lg: "min-h-[52px] px-6 py-3",
        icon: "size-11 p-0",
        "icon-sm": "size-11 p-0",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  type,
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : (type ?? "button")}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
export { Button, buttonVariants };
