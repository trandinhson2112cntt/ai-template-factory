import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

// Native <details>-based accordion: works without client JS, so sections stay
// server components. Swap for shadcn's Radix accordion if animation is needed.
function Accordion({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="accordion" className={cn("divide-y divide-border border-y", className)} {...props} />;
}

function AccordionItem({ title, children, className, name }: { title: React.ReactNode; children: React.ReactNode; className?: string; name?: string }) {
  return (
    <details name={name} data-slot="accordion-item" className={cn("group py-4", className)}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 type-h4 [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="pt-3 type-body text-muted-foreground">{children}</div>
    </details>
  );
}

export { Accordion, AccordionItem };
