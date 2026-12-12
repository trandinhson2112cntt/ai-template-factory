// Building blocks shared by every section. Sections compose these; they never
// hard-code colours, spacing or fonts (those come from tokens via CSS variables).
import * as React from "react";
import { icons, ImageIcon, type LucideProps } from "lucide-react";
import type { Field, Item, Layout, Link, Media, Section } from "@/core/site";
import { tokenVar } from "@/core/tokens";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";

/* ---------- layout ---------- */

// Literal class names so Tailwind can see them. compact = base, regular = md, wide = lg.
const COLS_BASE = ["", "grid-cols-1", "grid-cols-2", "grid-cols-3", "grid-cols-4", "grid-cols-5", "grid-cols-6"];
const COLS_MD = ["", "md:grid-cols-1", "md:grid-cols-2", "md:grid-cols-3", "md:grid-cols-4", "md:grid-cols-5", "md:grid-cols-6"];
const COLS_LG = ["", "lg:grid-cols-1", "lg:grid-cols-2", "lg:grid-cols-3", "lg:grid-cols-4", "lg:grid-cols-5", "lg:grid-cols-6"];
const clamp = (n: number) => Math.min(6, Math.max(1, Math.round(n)));

export function gridCols(c: Layout["columns"], cap?: number): string {
  const f = (n: number) => clamp(cap ? Math.min(n, cap) : n);
  return cn("grid", COLS_BASE[f(c.compact)], COLS_MD[f(c.regular)], COLS_LG[f(c.wide)]);
}

/** Resolve a token ref to a CSS var() expression, e.g. "space.6" -> "var(--space-6)". */
export function tv(ref: string | undefined, fallback?: string): string | undefined {
  const v = ref ? tokenVar(ref) : null;
  return v ? `var(${v}${fallback ? `, ${fallback}` : ""})` : fallback;
}

function backgroundStyle(bg: Layout["background"]): React.CSSProperties {
  const v = tokenVar(bg.token);
  if (bg.kind === "none" || !v) return {};
  const onVar = v.replace(/^--color-/, "--color-on-");
  const base: React.CSSProperties = { color: `var(${onVar}, var(--foreground))` };
  switch (bg.kind) {
    case "gradient":
      return { ...base, background: `linear-gradient(135deg, var(${v}), color-mix(in oklab, var(${v}) 65%, var(--color-background)))` };
    case "pattern":
      return { ...base, backgroundColor: `var(${v})`, backgroundImage: "radial-gradient(color-mix(in oklab, currentColor 12%, transparent) 1px, transparent 1px)", backgroundSize: "18px 18px" };
    default:
      return { ...base, backgroundColor: `var(${v})` };
  }
}

/** Marks text on a coloured band so muted text and borders follow the band's foreground. */
export function onBand(section: Section): boolean {
  return section.layout.background.kind !== "none" && !!tokenVar(section.layout.background.token) && section.layout.background.token !== "color.background";
}

const WIDTH = { full_bleed: "max-w-7xl", contained: "max-w-6xl", narrow: "max-w-3xl" } as const;

/**
 * Outer wrapper of every section: background, vertical padding, width, gap and
 * data attributes that let the desktop app map the preview back to IR sections.
 */
export function SectionShell({
  section,
  as: Tag = "section",
  className,
  innerClassName,
  children,
}: {
  section: Section;
  as?: "section" | "header" | "footer" | "nav";
  className?: string;
  innerClassName?: string;
  children: React.ReactNode;
}) {
  const { layout } = section;
  const band = onBand(section);
  return (
    <Tag
      id={section.id}
      data-section-role={section.role}
      data-section-variant={section.variant ?? "default"}
      data-ir-index={section.source?.index}
      data-motion-entrance={section.motion && section.motion.entrance !== "none" ? section.motion.entrance : undefined}
      data-motion-hover={section.motion && section.motion.hover !== "none" ? section.motion.hover : undefined}
      data-motion-loop={section.motion && section.motion.loop !== "none" ? section.motion.loop : undefined}
      className={cn("w-full", band && "[--muted-foreground:color-mix(in_oklab,currentColor_72%,transparent)] [--border:color-mix(in_oklab,currentColor_18%,transparent)]", className)}
      style={{
        ...backgroundStyle(layout.background),
        paddingBlock: tv(layout.padding_y, "var(--space-7)"),
        ["--section-gap" as string]: tv(layout.gap, "var(--space-5)"),
        ...(section.motion
          ? { ["--motion-duration" as string]: `${section.motion.duration_ms}ms`, ["--motion-stagger" as string]: `${section.motion.stagger_ms}ms` }
          : {}),
      }}
    >
      <div
        className={cn(
          "mx-auto flex w-full flex-col gap-[var(--section-gap)] px-5 md:px-8",
          WIDTH[layout.width],
          layout.alignment === "center" && "items-center text-center",
          innerClassName,
        )}
      >
        {children}
      </div>
    </Tag>
  );
}

/* ---------- content ---------- */

export function Icon({ name, ...props }: { name?: string } & LucideProps) {
  if (!name) return null;
  const key = name.replace(/(^|[-_ ])(\w)/g, (_, __, c: string) => c.toUpperCase()) as keyof typeof icons;
  const Cmp = icons[key];
  return Cmp ? <Cmp aria-hidden {...props} /> : null;
}

export function SectionHeading({
  eyebrow,
  title,
  subtitle,
  level = 2,
  align,
  className,
}: {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  level?: 1 | 2;
  align?: "start" | "center";
  className?: string;
}) {
  if (!eyebrow && !title && !subtitle) return null;
  const H = level === 1 ? "h1" : "h2";
  return (
    <div className={cn("flex max-w-3xl flex-col gap-3", align === "center" && "mx-auto items-center text-center", className)}>
      {eyebrow && <p className="type-small font-semibold uppercase tracking-wider text-primary">{eyebrow}</p>}
      {title && <H className={cn(level === 1 ? "type-h1 md:type-display" : "type-h2", "text-balance")}>{title}</H>}
      {subtitle && <p className={cn(level === 1 ? "type-body-lg" : "type-body", "text-pretty text-muted-foreground")}>{subtitle}</p>}
    </div>
  );
}

export function Body({ text, className }: { text?: string; className?: string }) {
  if (!text) return null;
  return (
    <div className={cn("flex flex-col gap-4 type-body", className)}>
      {text.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}
    </div>
  );
}

export function LinkButton({ link, size, className }: { link: Link; size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <Button asChild variant={link.variant ?? "primary"} size={size} className={className}>
      <a href={link.href}>
        {link.label}
        <Icon name={link.icon} />
      </a>
    </Button>
  );
}

export function Actions({ actions, className, size = "lg" }: { actions?: Link[]; className?: string; size?: "sm" | "md" | "lg" }) {
  if (!actions?.length) return null;
  return (
    <div className={cn("flex flex-wrap gap-3", className)}>
      {actions.map((a, i) => <LinkButton key={i} link={{ ...a, variant: a.variant ?? (i === 0 ? "primary" : "outline") }} size={size} />)}
    </div>
  );
}

/** Image, or a neutral token-coloured placeholder when no src is given yet. */
export function MediaBox({ media, className, rounded = true }: { media?: Media; className?: string; rounded?: boolean }) {
  if (!media) return null;
  const style = { aspectRatio: media.aspect ?? "16/10" };
  if (media.src)
    // eslint-disable-next-line @next/next/no-img-element
    return <img data-slot="media" src={media.src} alt={media.alt} style={style} className={cn("w-full object-cover", rounded && "rounded-lg", className)} />;
  return (
    <div
      data-slot="media"
      role="img"
      aria-label={media.alt}
      style={style}
      className={cn("flex w-full items-center justify-center bg-muted text-muted-foreground", rounded && "rounded-lg", className)}
    >
      <ImageIcon className="size-8 opacity-50" aria-hidden />
    </div>
  );
}

export function FieldInput({ field, className }: { field: Field; className?: string }) {
  const id = `f-${field.name}`;
  const common = { id, name: field.name, placeholder: field.placeholder, required: field.required };
  if (field.type === "textarea") return <Textarea {...common} className={className} />;
  if (field.type === "select")
    return (
      <select {...common} className={cn("h-10 rounded-md border border-input bg-card px-3 type-body text-card-foreground", className)}>
        {(field.options ?? []).map((o) => <option key={o}>{o}</option>)}
      </select>
    );
  if (field.type === "checkbox") return <input type="checkbox" {...common} className={cn("size-4 accent-[var(--primary)]", className)} />;
  return <Input type={field.type} aria-label={field.label} {...common} className={className} />;
}

/** Stacked form with labels. Submission is wired by a plugin or the generator. */
export function FieldsForm({ fields, submit, className }: { fields: Field[]; submit?: Link; className?: string }) {
  return (
    <form className={cn("flex w-full flex-col gap-4 text-left", className)} action={submit?.href ?? "#"}>
      {fields.map((f) => (
        <div key={f.name} className={cn("flex gap-2", f.type === "checkbox" ? "flex-row-reverse items-center justify-end" : "flex-col")}>
          <Label htmlFor={`f-${f.name}`}>{f.label}</Label>
          <FieldInput field={f} />
        </div>
      ))}
      <Button type="submit" size="lg" className="self-start">{submit?.label ?? "Submit"}</Button>
    </form>
  );
}

export function ItemLink({ item, children, className }: { item: Item; children: React.ReactNode; className?: string }) {
  return item.href ? <a href={item.href} className={cn("hover:underline", className)}>{children}</a> : <span className={className}>{children}</span>;
}
