import React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

// shadcn/ui Tabs pattern (New York, MIT), with the Radar's existing tab styles.
// Radix supplies focus management, directional keys and selection.
const cn = (...inputs) => twMerge(clsx(inputs));

export function Tabs(props) {
  return <TabsPrimitive.Root data-slot="tabs" {...props} />;
}

export function TabsList({ className, ...props }) {
  return <TabsPrimitive.List data-slot="tabs-list" className={cn("section-tabs", className)} {...props} />;
}

export function TabsTrigger({ className, ...props }) {
  return <TabsPrimitive.Trigger data-slot="tabs-trigger" className={cn("tab", className)} {...props} />;
}
