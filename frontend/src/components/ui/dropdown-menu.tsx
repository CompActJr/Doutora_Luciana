"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { DropdownMenu as MenuPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

const DropdownMenu = MenuPrimitive.Root;
const DropdownMenuTrigger = MenuPrimitive.Trigger;
const DropdownMenuRadioGroup = MenuPrimitive.RadioGroup;

function DropdownMenuContent({ className, sideOffset = 6, align = "end", ...props }: React.ComponentProps<typeof MenuPrimitive.Content>) {
  return <MenuPrimitive.Portal>
    <MenuPrimitive.Content data-slot="dropdown-menu-content" sideOffset={sideOffset} align={align}
      className={cn("z-50 min-w-44 overflow-hidden rounded-field border border-line bg-white p-1 text-navy-900 shadow-card outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0", className)}
      {...props} />
  </MenuPrimitive.Portal>;
}

function DropdownMenuLabel({ className, ...props }: React.ComponentProps<typeof MenuPrimitive.Label>) {
  return <MenuPrimitive.Label className={cn("px-3 pt-2 pb-1 text-[11px] font-extrabold tracking-wider text-ink-soft uppercase", className)} {...props} />;
}

function DropdownMenuRadioItem({ className, children, ...props }: React.ComponentProps<typeof MenuPrimitive.RadioItem>) {
  return <MenuPrimitive.RadioItem data-slot="dropdown-menu-radio-item"
    className={cn("relative flex min-h-11 cursor-pointer items-center gap-2 rounded-lg py-2 pr-9 pl-3 text-sm font-semibold outline-none select-none data-[highlighted]:bg-ivory data-[state=checked]:font-bold md:min-h-9 [&_svg]:size-4 [&_svg]:shrink-0", className)}
    {...props}>
    {children}
    <MenuPrimitive.ItemIndicator className="absolute right-3 flex items-center"><Check className="text-gold-700" /></MenuPrimitive.ItemIndicator>
  </MenuPrimitive.RadioItem>;
}

export { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem };
