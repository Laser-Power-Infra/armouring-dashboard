---
name: Armouring Dashboard
description: Order to dispatch for the armouring plants. A top bar in the colours of the department shown with a department switcher and that department's pages, a sidebar for a page's sub-pages, and one shared table.
colors:
  primary: "#1e3a8a"
  primary-ink: "#172c6b"
  primary-tint: "#e6ecfa"
  secondary: "#4f46e5"
  secondary-tint: "#ecebfc"
  secondary-soft: "#8b93c9"
  ground: "#f3f5f9"
  surface: "#ffffff"
  sunken: "#f7f8fb"
  rail: "#eceef2"
  ink: "#18202f"
  ink-2: "#5d6779"
  ink-3: "#8c95a6"
  line: "#e1e5ee"
  line-strong: "#c9cfdb"
  critical: "#b91c1c"
  critical-bg: "#fbe4e4"
  warning: "#b45309"
  warning-bg: "#fcf0dc"
  good: "#15803d"
  good-bg: "#e3f4e8"
typography:
  headline:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "3rem"
    fontWeight: 600
    lineHeight: "3.25rem"
    letterSpacing: "-0.025em"
    fontFeature: "tnum"
  figure:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "2.125rem"
    fontWeight: 600
    lineHeight: "2.375rem"
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  page:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: "1.875rem"
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: "1.625rem"
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "0em"
  label:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.25rem"
    letterSpacing: "0em"
  caption:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: "1rem"
    letterSpacing: "0.01em"
  mono:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
rounded:
  none: "0px"
  sm: "4px"
  full: "9999px"
spacing:
  gutter: "24px"
  gutter-phone: "16px"
  stage-row: "48px"
  topbar: "48px"
  sidebar: "232px"
  sidebar-rail: "56px"
  sidebar-item: "32px"
  control-height: "32px"
  table-head-height: "40px"
components:
  stage-bar:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    height: "{spacing.stage-row}"
    padding: "0 12px"
  sidebar:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.ink-2}"
    width: "{spacing.sidebar}"
    padding: "8px"
  sidebar-item:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "{spacing.sidebar-item}"
  sidebar-item-active:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "{spacing.control-height}"
  button-primary-hover:
    backgroundColor: "{colors.primary-ink}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "{spacing.control-height}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "{spacing.control-height}"
  badge-critical:
    backgroundColor: "{colors.critical-bg}"
    textColor: "{colors.critical}"
    typography: "{typography.caption}"
    rounded: "9999px"
    padding: "2px 8px"
  badge-warning:
    backgroundColor: "{colors.warning-bg}"
    textColor: "{colors.warning}"
    typography: "{typography.caption}"
    rounded: "9999px"
    padding: "2px 8px"
  badge-good:
    backgroundColor: "{colors.good-bg}"
    textColor: "{colors.good}"
    typography: "{typography.caption}"
    rounded: "9999px"
    padding: "2px 8px"
  table-head:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink-2}"
    height: "{spacing.table-head-height}"
    padding: "0 12px"
  popover:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "6px"
  sheet:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    width: "min(28rem, 100vw)"
---

# Design System: Armouring Dashboard

## Overview

**Creative North Star: "One Bar, One Rail, One Table"**

The app follows one order from enquiry to dispatch. A bar across the top holds the department switcher and the pages of the department shown. Each stage is a department and wears its own colours. A rail on the left holds the sub-pages of the chosen page. The page itself is a title, one muted "Updated …" line, a few figures and the shared table. Nothing else competes for attention.

The look is the tender executive dashboard's v3 design system (`app/v3.css`), copied as given and mapped onto this app's own token names in `app/globals.css`. It is light, flat and square: a cool grey ground, white tables with hairlines, near-black ink, and one deep navy for the bar, action and selection. Corners are never rounder than 4px. Motion is Apple-style: critically damped springs that start from where the element is, and a fade when the reader asks for reduced motion.

Decisions the user made, recorded here as fixed (10-Dec-26): v3 design from the tender dashboard; one blue top bar with the stage tabs and their sub-tabs, logo only, no app name; the sidebar holds every third-level choice (views, sections, filters by kind) with icons, labels, counts, sub-items, and can be collapsed; no segmented controls inside a page, and inner tabs only to keep one table per tab (15-Dec-26); explanations behind an (i) icon; setup forms behind one Settings button that opens a sheet; no card inside a card; no maximum page width; every data table is the one shared table.

**Key Characteristics:**
- Top bar in the department's colour, then a sidebar only on pages that have sub-pages or views; the page moves right by the sidebar's width.
- Page = one line with title, (i), "Updated …" and actions; one row of small number cards; closed accordions for forms; tabs; then the table down to the window's bottom (user, 25-Dec-26). The rule is in `AGENTS.md`, the examples at `/design-system/layouts`. No boxes around sections.
- Flat white surfaces with 1px hairlines; one floating shadow for popovers and sheets.
- Bricolage Grotesque for all text and figures, Geist Mono only for identifiers.
- 4px corners at most; circles stay circles (avatars, count badges, spinners) and badges are pills.
- Springs with no bounce for anything that moves; press scales to 96% and springs back.

## Colors

A cool neutral palette, one theme per department (primary, secondary, accent) and three status colours. The navy and indigo below are the values where no department is shown (sign-in, printed cards).

### Department themes (user, 24-Dec-26)
Each department gives its primary (lightness, chroma, hue) in `app/departments.css`; the same formula makes its secondary and accent. The primaries are soft on the eye (chroma at most 0.145, no dark yellow, no neon) yet clearly apart (about 0.07 or more in OKLab between any two), and carry white text at 4.5 to 1 or better (user, 24-Dec-26: the first set was too alike, the second too loud). Never set a department colour by hand in a component: use the tokens.
- **Primary** (`accent`, `primary`): the top bar, primary buttons, links, what is selected.
- **Secondary** (`secondary`, the hue 35° before; blue on Production): the sidebar's tint and marked icon, a chart's second series.
- **Accent** (`mark`, the opposite hue): only the line under the page shown, in the top bar.

In the order of the work: Marketing rose, Purchase violet, Enquiry blue, Quotation wine, Contract green, MC teal, Production terracotta, Inspection call petrol, Nomination pine, Inspection report orchid, Dispatch instruction sky, Sales navy. Beside the flow: HR plum, Legal walnut, Management midnight, Asset stone, Settings graphite. Company-wide pages belong to no department and are slate.

### Primary
- **Plant Navy** (`primary`): the top bar's background, primary buttons, links, the sidebar's active icon, an active filter or sort in a column header, the focus ring, the caret and checkbox tick.
- **Deep Navy** (`primary-ink`): primary button hover; the active plant chip's text in the sub-tab row.
- **Navy Mist** (`primary-tint`): selected row and quiet-button hover; the selection colour.

### Secondary
- **Indigo** (`secondary`): a machine with no work, as a figure and as its sentence.
- **Soft Indigo** (`secondary-soft`): the second series in a chart. Lighter than the navy on purpose, so the two series differ in lightness on a washed-out projector or in grey. Charts only, never text.

### Tertiary
Status colours. Each has a strong tone for text and marks and a pale background for badges.
- **Alarm Red** (`critical`, `critical-bg`): out-of-date data, failed loads, field errors, the red count badge in the sidebar, the Demo chip.
- **Rust Amber** (`warning`, `warning-bg`): not approved, planned but not approved, caution notes.
- **Field Green** (`good`, `good-bg`): a positive badge. Rare: a normal state is plain grey text.

### Neutral
- **Ground** (`ground`): page background.
- **Surface** (`surface`): tables, popovers, sheets, the active sidebar item.
- **Sunken** (`sunken`): table header row.
- **Rail** (`rail`): the sidebar.
- **Ink / Ink 2 / Ink 3** (`ink`, `ink-2`, `ink-3`): main text; labels, column headers, idle sidebar items; "Updated …" lines, counts, placeholders, the empty-cell dash.
- **Line / Line strong** (`line`, `line-strong`): hairlines between rows and around surfaces; control outlines.

### Dark mode
Light is the default; the moon / sun button in the top bar switches, kept per browser (user, 16-Dec-26). `app/dark.css` gives the same token names dark values under `html[data-theme="dark"]`: black page, `#1c1c1e` surfaces, `#2c2c2e` for popovers. Navy splits in two: a light blue for text and lines, a deeper blue (`*-fill`) under white text. The yellow highlighted row becomes coffee (`#402d21`). Production cards, plant drawings, document previews and everything printed stay light.

### Named Rules
**The One Theme Rule.** A page shows only its department's three colours and the status colours. A page section never gets a colour of its own. (Replaced the One Navy Rule: user, 24-Dec-26.)

**The Status Has A Word Rule.** Red, amber and green never appear alone: a red time says "Out of date", an amber badge says "Not approved". Every chart colour is named in a legend.

**The Normal Is Grey Rule.** A normal state is plain grey text. Only the exception gets a coloured badge.

## Typography

**Display and Body Font:** Bricolage Grotesque (with system-ui), chosen by the user (26-Dec-26)
**Label/Mono Font:** Geist Mono, for codes and identifiers only

**Character:** One face with character for everything; a figure reads before its label by its weight and size, not by a second face. The base size is small (13px) because the screens are tables.

### Hierarchy
- **Headline** (600, 3rem, line 3.25rem, -0.025em): the large answers at the top of a dashboard. Rare.
- **Figure** (600, 2.125rem, -0.02em): the main number of a stat. At 800 where set with the `type-stat` role.
- **Page** (600, 1.5rem, -0.015em): the page title, one per page.
- **Title** (600, 1.25rem, -0.01em): a section title on the page.
- **Body** (400, 0.8125rem, line 1.45): default text, table cells, sidebar items.
- **Label** (400, 0.875rem): notes under figures, form labels at 500.
- **Caption** (500, 0.75rem, +0.01em): column headers, badges, "Updated …" lines.

### Named Rules
**The Lined-Up Figures Rule.** Every number that can sit above or below another uses tabular figures (`num`): table columns, stats, times, sidebar counts.

**The Sentence Case Rule.** Titles, labels, column headers and buttons are sentence case. No all-caps eyebrows.

**The One Line Of Prose Rule.** Under a page title there is at most one muted line ("Updated 9 Dec, 19:22"). Explanations, sources and how-to text live behind the (i) icon.

## Layout

The page is full width: no centred maximum-width column anywhere.

- **Top bar** (48px; 88px in two rows below 768px; full width, sticky): the logo, the department switcher, the pages of the department shown, the plant picker (Production only), the theme button, then the account. The switcher's panel holds every department and, under a line, the Flow overview. Settings (masters, escalation matrix, connectors, admin pages) is shown to the admin and the developers only (user, 24-Dec-26). A page that belongs to a department is a page of that department, never a tab of its own. Departments are never numbered (user, 24-Dec-26).
- **Sidebar** (232px; 56px rail when collapsed or below 768px): fixed under the top bar, only on pages that have sub-pages or views. Items have an icon, a label, an optional muted count or red badge, and nested sub-items behind a chevron. Ctrl+B or the Collapse button at its foot toggles it; the choice is kept per browser. The page and the bar's left edge slide with it (280ms ease-out; none with reduced motion).
- **Page:** 24px gutter (16px on phones), 12px between blocks. Order: header line, number cards, accordions, tabs, table. A section is a title and its content, separated by space, never by a box.
- **Phones:** the sidebar stays an icon rail so the page keeps its width; the department's pages are the bar's second row and scroll sideways; tables scroll sideways with the first column pinned.

**The No Third Bar Rule.** One row of pages in the top bar, then the sidebar. A third row of tabs, a segmented control or a row of view chips inside the page is not allowed.

**The No Box In A Box Rule.** A table is never inside a card, and a card is never inside a card. One surface per piece of content.

## Elevation & Depth

Flat. Depth comes from tone (white on grey, grey rail) and 1px hairlines drawn as inset box-shadows so they add no size.

### Shadow Vocabulary
- **Card** (`0 0 0 1px line, 0 1px 3px rgb(0 0 0 / 0.05)`): the active sidebar item only.
- **Pop** (`0 0 0 1px line, 0 8px 28px rgb(24 32 47 / 0.14)`): column menus, the (i) tip, the account menu.
- **Sheet** (`0 0 0 1px line, 0 24px 64px rgb(24 32 47 / 0.22)`): the Settings sheet and dialogs, over a navy-tinted scrim.

The sticky table header is glass: white at 72% with a 20px blur; solid white under reduced transparency or more contrast.

**The Floats Get The Shadow Rule.** If it stays on the page it has a hairline and no shadow. If it floats and goes away it has a shadow.

## Shapes

Square by default. Every radius token is capped at 4px (`app/v3.css` sets sm through 4xl to 0.25rem, and any arbitrary `rounded-[…]` is forced to it). Circles stay round: avatar, spinner, switch, the sidebar's red count badge, the Demo chip. Tables, bars, swatches and dividers are square. Icons are lucide line icons at 16px.

## Components

### Top bar
The department's primary, white text. The switcher is a small white button (28px): the department's icon, its name, a chevron. It opens a panel as wide as the screen, with six tiles across (four, three, then two on smaller screens): each has its icon on its own department's primary, its name and its pages in one muted line; the one shown is tinted (user, 24-Dec-26: picked from four designs). The pages stand beside the button, 95% white; the one shown is white with a 3px accent line at its foot. On a page switch the page cross-fades (200ms), the bar recolours in place and the line slides to the new page (view transitions, `app/globals.css`); reduced motion only fades.

### Sidebar
Rail tinted with the secondary. Item 32px (sub-items 28px, smaller text, indented). Idle: grey text, grey icon, hover fill. Active: white surface with the card shadow, ink text, secondary-coloured icon; only the deepest entry shown is marked, its parent is just medium weight. Counts are muted tabular figures at the right; a red round badge replaces the count when something waits for action. Collapsed: icons only, labels as tooltips.

### Page header
`PageHeader`: one line. Back link if any, title at block-title size, (i) button when there is an explanation, "Updated …" in muted small text (red "Out of date" when stale), actions on the right, wrapping under on narrow screens. One primary action at most.

### Info tip
A 16px (i) button. Opens an anchored popover that scales from its top-left on a spring (no bounce, 0.3s); a plain fade with reduced motion. Holds the explanation, data sources and their times.

### Settings sheet
One Settings button in the header actions. Opens a native modal dialog: a scrim fades in and a white panel slides in from the right on a spring (no bounce, 0.35s), and leaves the same way. Escape or the scrim closes it. Holds setup forms (rules, numbers, cutover, regenerate) that are not the page's daily job.

### Buttons
32px tall, 4px corners, 12px side padding, medium weight. Primary navy with white text; secondary white with a strong inset outline; quiet text only. Press: scales to 96% at once (90ms), springs back with a slight overshoot on release (600ms). Disabled 50%. Focus: 3px navy outline with a 2px gap.

### Data table
The one table (`components/table/`, served by `/api/tables/<name>`). Server-side paging, search, sort and column filters with counts.
- Header row 40px on the sunken tone, caption-size grey names with a caret; a filtered column turns navy.
- Rows separated by hairlines; numbers right-aligned in tabular figures; empty value is a grey dash; custom cells clamp at three lines.
- Adaptive chrome: a small unfiltered table (10 rows or fewer, page one) hides its search toolbar and pager. Larger tables show search at the top left and "1–10 of 51", rows per page, Previous and Next below.
- The table fills the width; a filler column takes spare space so set columns keep their widths.

### Number card
`Stat` inside `Stats` (`components/ui/stat.tsx`). White surface with a hairline, 8px by 10px padding: a 32px soft-tinted icon square, a small grey label, the figure at body size and semibold in tabular figures, an optional unit. The note is behind the card's (i). Tone tints the icon and the figure, never the whole card. A card that filters the table is a button and turns blue while it is the filter; a card can also link to its list. At most 6 to 7 on a page, the others in an accordion.

### Accordion
`Accordion` (`components/ui/accordion.tsx`). A 36px row with icon, title, a badge for what waits, a one-line hint and a chevron. Closed when the page opens; the form opens in place and the table gives up only that height.

### Badge
`Badge` (`components/ui/badge.tsx`), the only one. A pill in caption size on a soft tone: critical, warning, good, accent, neutral, and mint, butter, apricot, rose for kinds that are not a status. The same in a table cell and on a page. `ToggleBadge` is the badge that is switched on and off: an empty circle on grey when off; a filled tick, a 2px ring and semibold text on the accent tint when on.

### Empty and error
Empty is one grey line that says what will fill it. Error is a red note with Try again. One failed section never blanks the page.

### KGP Cards (a fixed look of their own)
The production card pages print as issued documents and do not use this system inside the card. Their look was approved by the MD on 18-Nov-26 and is fixed by `docs/KGP_4_Cards_Build_Spec.md` section 2.2 (Roboto 9pt, card blue `#1c3a6b`, every cell bordered, A4 landscape), scoped to `.kgp-card`. Only the chrome around the card uses this system. Kharagpur and Poly Park cards are never mixed.

## Do's and Don'ts

### Do:
- **Do** put every view switch of a page in the sidebar, with its row count.
- **Do** put explanations behind the (i) icon, the page's forms in a closed accordion and setup forms behind the Settings sheet.
- **Do** show one muted "Updated …" line, and say "Out of date" in red words when stale.
- **Do** build every data table with the shared table; add a missing feature to `components/table/`.
- **Do** animate with critically damped springs (`bounce: 0`, 0.3–0.4s) from the current position, enter and exit along the same path, and fade only under reduced motion.
- **Do** use `num` on every figure in a column, stat or count.
- **Do** keep the 3px navy focus outline visible.

### Don't:
- **Don't** add tabs, segmented controls or view chips inside a page.
- **Don't** wrap a table or a section in a card, or a card in a card.
- **Don't** write paragraphs of explanation on the page.
- **Don't** wrap the page in a maximum-width column.
- **Don't** round anything past 4px except true circles; no pills as containers.
- **Don't** put a shadow on a table, a section or a button.
- **Don't** use red, amber or green for decoration or a non-status series.
- **Don't** write a colour into a component. Use a token, so dark mode (`app/dark.css`) follows; white text goes only on `bg-primary`, `bg-accent`, `bg-secondary`, `bg-critical` or `bg-bad`.
- **Don't** show the app's name or a tagline in the top bar; the logo is enough.
- **Don't** write that a machine is "free" or "idle"; its men "can be utilized for some other purposes".
