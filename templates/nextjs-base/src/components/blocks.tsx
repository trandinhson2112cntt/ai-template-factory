// Building blocks shared by every section. Sections compose these; they never
// hard-code colours, spacing or fonts (those come from tokens via CSS variables).
import * as React from "react";
import { icons, ImageIcon, type LucideProps } from "lucide-react";
import type { Field, Item, Layout, Link, Media, Section } from "@/core/site";
import { luminance, onColor, tokenVar } from "@/core/tokens";
import { styleAttrs } from "@/core/styles";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { CarouselControls } from "@/components/carousel-controls";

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
  padding,
  style,
  children,
}: {
  section: Section;
  style?: React.CSSProperties;
  as?: "section" | "header" | "footer" | "nav";
  className?: string;
  innerClassName?: string;
  /** Overrides the layout's vertical padding (CSS length). */
  padding?: string;
  children: React.ReactNode;
}) {
  const { layout } = section;
  const band = onBand(section);
  const m = layout.measured;
  const cover = section.content.background;
  const st = styleAttrs(section.style);
  return (
    <Tag
      id={section.id}
      data-section-id={section.id}
      data-has-background={cover ? "" : undefined}
      {...st.attrs}
      data-section-role={section.role}
      data-section-variant={section.variant ?? "default"}
      data-ir-index={section.source?.index}
      data-motion-entrance={section.motion && section.motion.entrance !== "none" ? section.motion.entrance : undefined}
      data-motion-hover={section.motion && section.motion.hover !== "none" ? section.motion.hover : undefined}
      data-motion-loop={section.motion && section.motion.loop !== "none" ? section.motion.loop : undefined}
      className={cn(
        "w-full",
        (band || m?.background || cover) && "[--muted-foreground:color-mix(in_oklab,currentColor_72%,transparent)] [--border:color-mix(in_oklab,currentColor_18%,transparent)]",
        m?.height && "lg:min-h-[var(--section-min-h)]",
        m?.gap_after && "lg:mb-[var(--section-gap-after)]",
        "py-[var(--section-py)]",
        m?.pad_top !== undefined && !padding && !m.fixed && "lg:pt-[var(--m-pt)] lg:pb-[var(--m-pb)]",
        m?.fixed && "lg:flex lg:h-[var(--section-min-h)] lg:flex-col lg:justify-center lg:py-0",
        m?.item_background && "[&_[data-slot=card]]:bg-[var(--item-bg)]",
        // Repeated items (cards, tiles) as tall as on the source.
        m?.item_height && "lg:[&_[data-slot=card]]:min-h-[var(--item-min-h)] lg:[&_[data-slot=item]]:min-h-[var(--item-min-h)]",
        cover && "relative isolate flex flex-col overflow-hidden",
        className,
      )}
      style={{
        ...backgroundStyle(layout.background),
        ...(m?.background ? { backgroundColor: m.background, color: m.text ?? onColorCss(m.background) } : {}),
        ...(m?.text ? { color: m.text } : {}),
        ...(m?.height ? { ["--section-min-h" as string]: `${m.height}px` } : {}),
        ...(m?.panel
          ? { ["--panel-bg" as string]: m.panel.background, ["--panel-r" as string]: `${m.panel.radius}px`, ["--panel-w" as string]: `${m.panel.width}px`, ["--panel-fg" as string]: m.panel.text ?? onColor(m.panel.background) }
          : {}),
        ...(m?.item_background ? { ["--item-bg" as string]: m.item_background } : {}),
        ...(m?.gap_after ? { ["--section-gap-after" as string]: `${m.gap_after}px` } : {}),
        ...(m?.item_height ? { ["--item-min-h" as string]: `${m.item_height}px` } : {}),
        // Via variables (not inline padding) so measured padding can take over at wide size.
        ["--section-py" as string]: padding ?? tv(layout.padding_y, "var(--space-7)"),
        ...(m?.pad_top !== undefined && !padding ? { ["--m-pt" as string]: `${m.pad_top}px`, ["--m-pb" as string]: `${m.pad_bottom ?? m.pad_top}px` } : {}),
        ["--section-gap" as string]: tv(layout.gap, "var(--space-5)"),
        ...(section.motion
          ? { ["--motion-duration" as string]: `${section.motion.duration_ms}ms`, ["--motion-stagger" as string]: `${section.motion.stagger_ms}ms` }
          : {}),
        ...st.vars,
        ...style,
      }}
    >
      {cover && <CoverMedia media={cover} dark={!!m?.text && luminance(m.text) > 0.5} />}
      <div
        className={cn(
          "mx-auto flex w-full flex-col gap-[var(--section-gap)] px-5 md:px-8",
          cover && "flex-1",
          m?.panel && "lg:max-w-[var(--panel-w)] lg:rounded-[var(--panel-r)] lg:bg-[var(--panel-bg)] lg:p-[var(--space-8)] lg:text-[var(--panel-fg)] overflow-hidden",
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

export function hasIcon(name?: string): boolean {
  if (!name) return false;
  const key = name.replace(/(^|[-_ ])(\w)/g, (_, __, c: string) => c.toUpperCase()) as keyof typeof icons;
  return !!icons[key];
}

export function Icon({ name, ...props }: { name?: string } & LucideProps) {
  if (!name) return null;
  const key = name.replace(/(^|[-_ ])(\w)/g, (_, __, c: string) => c.toUpperCase()) as keyof typeof icons;
  const Cmp = icons[key];
  return Cmp ? <Cmp aria-hidden {...props} /> : null;
}

/** Measured heading size/weight/width from the source (layout facts), as SectionHeading props. */
export function titleProps(section: { layout: { measured?: { title_size?: number; title_weight?: number; title_width?: number } } }) {
  const m = section.layout.measured;
  return { titleSize: m?.title_size, titleWeight: m?.title_weight, titleWidth: m?.title_width };
}

export function SectionHeading({
  eyebrow,
  title,
  subtitle,
  level = 2,
  align,
  className,
  titleSize,
  titleWeight,
  titleWidth,
}: {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  level?: 1 | 2;
  align?: "start" | "center";
  className?: string;
  /** Measured heading size on the source at wide size (px); applies from lg up. */
  titleSize?: number;
  titleWeight?: number;
  /** Measured heading box width (px): keeps the source's line breaks. */
  titleWidth?: number;
}) {
  if (!eyebrow && !title && !subtitle) return null;
  const H = level === 1 ? "h1" : "h2";
  const sized = titleSize
    ? { ["--title-size" as string]: `${titleSize}px`, ...(titleWidth ? { ["--title-w" as string]: `${titleWidth + 8}px` } : {}), ...(titleWeight ? { fontWeight: titleWeight } : {}) }
    : undefined;
  return (
    <div data-slot="heading" className={cn("flex max-w-3xl flex-col gap-3", align === "center" && "mx-auto items-center text-center", titleSize && titleSize > 64 && "max-w-5xl", className)}>
      {eyebrow && <p data-slot="eyebrow" data-edit="eyebrow" className="type-small font-semibold uppercase tracking-wider text-primary">{eyebrow}</p>}
      {title && (
        <H
          data-slot="title"
          data-edit="title"
          style={sized}
          className={cn(level === 1 ? "type-h1 md:type-display" : "type-h2", "whitespace-pre-line text-balance", titleSize && "lg:text-[length:var(--title-size)]", titleSize && titleWidth && "lg:max-w-[var(--title-w)]", titleSize && titleSize > 64 && "lg:leading-[0.9]")}
        >
          {title}
        </H>
      )}
      {subtitle && <p data-slot="subtitle" data-edit="subtitle" className={cn(level === 1 ? "type-body-lg" : "type-body", "text-pretty text-muted-foreground")}>{subtitle}</p>}
    </div>
  );
}

export function Body({ text, className }: { text?: string; className?: string }) {
  if (!text) return null;
  return (
    <div data-edit="body" className={cn("flex flex-col gap-4 type-body", className)}>
      {text.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}
    </div>
  );
}

export function LinkButton({ link, size, className, edit }: { link: Link; size?: "sm" | "md" | "lg"; className?: string; edit?: string }) {
  return (
    <Button asChild variant={link.variant ?? "primary"} size={size} className={className}>
      <a href={link.href} data-edit={edit}>
        {link.label}
        <Icon name={link.icon} />
      </a>
    </Button>
  );
}

export function Actions({ actions, className, size = "lg" }: { actions?: Link[]; className?: string; size?: "sm" | "md" | "lg" }) {
  if (!actions?.length) return null;
  return (
    <div data-slot="actions" className={cn("flex flex-wrap gap-3", className)}>
      {actions.map((a, i) => <LinkButton key={i} edit={`actions.${i}`} link={{ ...a, variant: a.variant ?? (i === 0 ? "primary" : "outline") }} size={size} />)}
    </div>
  );
}

/** Image, or a neutral token-coloured placeholder when no src is given yet. */
export function MediaBox({ media, className, rounded = true, edit = "media" }: { media?: Media; className?: string; rounded?: boolean; edit?: string }) {
  if (!media) return null;
  const style = { ["--media-aspect" as string]: media.aspect ?? "16/10", aspectRatio: "var(--st-img-aspect, var(--media-aspect))" };
  if (media.src && media.kind === "video")
    return <video data-slot="media" data-edit={edit} src={media.src} aria-label={media.alt} autoPlay muted loop playsInline style={style} className={cn("w-full object-cover", rounded && "rounded-lg", className)} />;
  if (media.src)
    // eslint-disable-next-line @next/next/no-img-element
    return <img data-slot="media" data-edit={edit} src={media.src} loading="lazy" referrerPolicy="no-referrer" alt={media.alt} style={style} className={cn("w-full object-cover", rounded && "rounded-lg", className)} />;
  return (
    <div
      data-slot="media"
      data-edit={edit}
      role="img"
      aria-label={media.alt}
      style={style}
      className={cn("relative flex w-full items-center justify-center overflow-hidden bg-muted text-muted-foreground", rounded && "rounded-lg", className)}
    >
      {media.tones?.length ? <Tones tones={media.tones} /> : <ImageIcon className="size-8 opacity-50" aria-hidden />}
    </div>
  );
}

/** Soft colour field from a grid of tones (4 per row): a placeholder with the mood of the source media. */
export function Tones({ tones }: { tones: string[] }) {
  const cols = Math.min(4, tones.length);
  return (
    <div
      aria-hidden
      className="absolute inset-0 grid scale-125 blur-3xl"
      style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}
    >
      {tones.map((t, i) => <div key={i} style={{ backgroundColor: t }} />)}
    </div>
  );
}

/** Media behind a whole section (photo / video hero), with a scrim so text on top stays readable. */
export function CoverMedia({ media, dark }: { media: Media; dark: boolean }) {
  const fill = "absolute inset-0 -z-10 h-full w-full object-cover";
  return (
    <div aria-hidden={!media.src} className="absolute inset-0 -z-10 overflow-hidden bg-muted">
      {media.src && media.kind === "video" ? (
        <video src={media.src} autoPlay muted loop playsInline className={fill} aria-label={media.alt} />
      ) : media.src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={media.src} alt={media.alt} className={fill} referrerPolicy="no-referrer" />
      ) : media.tones?.length ? (
        <Tones tones={media.tones} />
      ) : null}
      <div className={cn("absolute inset-0", dark ? "bg-black/20" : "bg-white/10")} />
    </div>
  );
}

function onColorCss(hex: string): string {
  return onColor(hex);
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

/** Code sample card: optional tabs, numbered lines, language label. */
export function CodeCard({ code, className }: { code: NonNullable<Section["content"]["code"]>; className?: string }) {
  const lines = (code.text || "// example").split("\n");
  return (
    <div data-slot="code" className={cn("w-full overflow-hidden rounded-lg border bg-card text-left text-card-foreground shadow-1", className)}>
      {!!code.tabs?.length && (
        <div className="flex gap-1 overflow-x-auto border-b px-3">
          {code.tabs.map((t, i) => (
            <span key={i} className={cn("whitespace-nowrap px-3 py-2 type-small font-semibold", i === 0 ? "border-b-2 border-primary text-primary" : "text-muted-foreground")}>{t}</span>
          ))}
        </div>
      )}
      <pre className="overflow-x-auto p-4 font-mono text-sm leading-6">
        {lines.map((l, i) => (
          <div key={i} className="flex gap-4"><span className="w-6 shrink-0 text-right text-muted-foreground/60 select-none">{i + 1}</span><code>{l}</code></div>
        ))}
      </pre>
      {code.language && <div className="border-t px-4 py-2 type-caption text-muted-foreground">{code.language}</div>}
    </div>
  );
}

/**
 * Container of a section's repeated items. Grid by default; section.style.items can turn it into
 * a carousel (scroll-snap track + arrows) or a single-column list (CSS in globals.css).
 */
export function ItemsGrid({
  section,
  className,
  cap,
  as: Tag = "div",
  children,
}: {
  section: Section;
  className?: string;
  cap?: number;
  as?: "div" | "ol" | "ul" | "dl";
  children: React.ReactNode;
}) {
  const layout = section.style?.items?.layout ?? "grid";
  return (
    <>
      <Tag data-slot="items" className={cn(gridCols(section.layout.columns, cap), "w-full gap-[var(--section-gap)] text-left", className)}>{children}</Tag>
      {layout === "carousel" && <CarouselControls autoplay={section.style?.items?.autoplay} />}
    </>
  );
}
