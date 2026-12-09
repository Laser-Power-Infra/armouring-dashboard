"use client";

import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { Check, Loader2, type LucideIcon } from "lucide-react";

// The few primitives the table needs, after tender's components/v2/ui (button, field, overlay, page, cells).
// Classes resolve through app/v3.css. Overlays use the native Popover API instead of @base-ui (not installed).

/** Joins class names. shortcut: no tailwind-merge, so a later class does not drop a conflicting earlier one; keep overrides non-conflicting. */
export const cn = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

const VARIANTS = {
  primary: "bg-accent text-on-accent hover:brightness-110",
  secondary: "bg-surface text-ink edge not-disabled:hover:bg-hover",
  ghost: "text-ink-2 not-disabled:hover:bg-hover",
} as const;

const SIZES = {
  sm: "h-7 px-2.5 text-xs gap-1.5 rounded-md",
  md: "h-8 px-3 text-md gap-1.5 rounded-lg",
} as const;

export function Button({
  variant = "secondary",
  size = "md",
  icon,
  className,
  children,
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES; icon?: ReactNode }) {
  return (
    <button
      type={type}
      className={cn("press inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium disabled:opacity-50", VARIANTS[variant], SIZES[size], className)}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  size = "md",
  className,
  children,
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; size?: "sm" | "md" }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn("press not-disabled:hover:bg-hover inline-flex shrink-0 items-center justify-center rounded-md text-ink-2 disabled:opacity-50", size === "sm" ? "size-6" : "size-8", className)}
      {...rest}
    >
      {children}
    </button>
  );
}

export const FIELD =
  "edge w-full rounded-lg bg-surface px-2.5 text-md text-ink placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50";

export function Input({ className, ref, ...rest }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input ref={ref} className={cn(FIELD, "h-8", className)} {...rest} />;
}

/** The box alone, for a row that is already a checkbox or a menu item. */
export function CheckMark({ checked }: { checked: boolean }) {
  return (
    <span aria-hidden className={cn("flex size-3.5 shrink-0 items-center justify-center rounded-[0.25rem]", checked ? "bg-accent text-on-accent" : "edge")}>
      {checked && <Check className="size-3" strokeWidth={3} />}
    </span>
  );
}

/** Pick one of a few options that fit on a line. */
export function Choice<T extends string | boolean | null>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <Button key={String(o.value)} size="sm" variant={value === o.value ? "primary" : "secondary"} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </Button>
      ))}
    </div>
  );
}

export const Dash = () => <span className="text-ink-3">–</span>;
export const Spinner = ({ className }: { className?: string }) => <Loader2 className={cn("animate-spin size-3.5", className)} aria-hidden />;

/** Centred message for nothing-to-show and could-not-load. */
export function EmptyState({ icon: Icon, tone = "neutral", title, description, action }: { icon: LucideIcon; tone?: "neutral" | "bad"; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex max-w-sm flex-col items-center gap-2 text-center">
      <Icon className={cn("size-5", tone === "bad" ? "text-bad" : "text-ink-3")} aria-hidden />
      <p className="font-medium">{title}</p>
      {description && <p className="text-ink-2">{description}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

/** Content capped at three lines; the rest scrolls inside the cell. */
export function Clamp({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <div title={title} className="thumb-scrollbar max-h-[3lh] overflow-hidden whitespace-pre-line wrap-break-word hover:overflow-y-auto pointer-coarse:overflow-y-auto">
      {children}
    </div>
  );
}

/**
 * A panel anchored to its trigger. Native Popover API: top layer (never clipped by the scrolling table), Escape,
 * outside click and focus return come from the browser. The content mounts only while open, so mounting is "opened".
 */
export function Popover({
  trigger,
  label,
  children,
  align = "start",
  className,
}: {
  /** What the trigger button shows; it gets `triggerProps`' classes. */
  trigger: { content: ReactNode; className?: string; title?: string };
  /** Accessible name of the trigger. */
  label: string;
  children: ReactNode;
  align?: "start" | "end";
  className?: string;
}) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const edge = 8;
    const place = () => {
      const t = document.querySelector<HTMLElement>(`[popovertarget="${CSS.escape(id)}"]`)?.getBoundingClientRect();
      if (!t || !el.matches(":popover-open")) return;
      const below = window.innerHeight - t.bottom - 6 - edge;
      const above = t.top - 6 - edge;
      el.style.maxHeight = "none";
      const up = el.scrollHeight > below && above > below;
      el.style.maxHeight = `${Math.max(120, up ? above : below)}px`;
      const x = align === "end" ? t.right - el.offsetWidth : t.left;
      el.style.left = `${Math.max(edge, Math.min(x, window.innerWidth - el.offsetWidth - edge))}px`;
      el.style.top = `${up ? Math.max(edge, t.top - 6 - el.offsetHeight) : t.bottom + 6}px`;
    };
    // Content arrives after opening (filter values from the server): place again whenever it changes.
    const grown = new MutationObserver(place);
    const toggled = (e: Event) => {
      const isOpen = (e as ToggleEvent).newState === "open";
      setOpen(isOpen);
      if (isOpen) {
        requestAnimationFrame(place);
        grown.observe(el, { childList: true, subtree: true });
        window.addEventListener("resize", place);
        window.addEventListener("scroll", place, true);
      } else {
        grown.disconnect();
        window.removeEventListener("resize", place);
        window.removeEventListener("scroll", place, true);
      }
    };
    el.addEventListener("toggle", toggled);
    return () => {
      el.removeEventListener("toggle", toggled);
      grown.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [id, align]);

  return (
    <>
      <button type="button" popoverTarget={id} aria-label={label} title={trigger.title ?? label} aria-haspopup="dialog" aria-expanded={open} className={trigger.className}>
        {trigger.content}
      </button>
      <div
        ref={ref}
        id={id}
        popover="auto"
        className={cn("pop fixed inset-auto m-0 max-w-[min(26rem,calc(100vw-16px))] overflow-auto rounded-xl p-3 text-left text-md font-normal text-ink", className)}
      >
        {open && children}
      </div>
    </>
  );
}
