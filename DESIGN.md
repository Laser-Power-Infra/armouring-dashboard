---
name: Armouring Dashboard
description: Order to dispatch for the armouring plants. A navy stage bar, a sidebar for the pages of a stage, and one shared table.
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
    fontFamily: "Manrope, Noto Sans, system-ui, sans-serif"
    fontSize: "3rem"
    fontWeight: 600
    lineHeight: "3.25rem"
    letterSpacing: "-0.025em"
    fontFeature: "tnum"
  figure:
    fontFamily: "Manrope, Noto Sans, system-ui, sans-serif"
    fontSize: "2.125rem"
    fontWeight: 600
    lineHeight: "2.375rem"
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  page:
    fontFamily: "Noto Sans, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: "1.875rem"
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Noto Sans, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: "1.625rem"
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Noto Sans, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "0em"
  label:
    fontFamily: "Noto Sans, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.25rem"
    letterSpacing: "0em"
  caption:
    fontFamily: "Noto Sans, system-ui, sans-serif"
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
  sub-row: "40px"
  topbar: "88px"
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
    rounded: "{rounded.sm}"
    padding: "2px 6px"
  badge-warning:
    backgroundColor: "{colors.warning-bg}"
    textColor: "{colors.warning}"
    typography: "{typography.caption}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
  badge-good:
    backgroundColor: "{colors.good-bg}"
    textColor: "{colors.good}"
    typography: "{typography.caption}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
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

The app follows one order from enquiry to dispatch. A navy bar across the top holds the eight stages and, under them, the pages of the chosen stage. A grey rail on the left holds the views of the page you are on. The page itself is a title, one muted "Updated …" line, a few figures and the shared table. Nothing else competes for attention.

The look is the tender executive dashboard's v3 design system (`app/v3.css`), copied as given and mapped onto this app's own token names in `app/globals.css`. It is light, flat and square: a cool grey ground, white tables with hairlines, near-black ink, and one deep navy for the bar, action and selection. Corners are never rounder than 4px. Motion is Apple-style: critically damped springs that start from where the element is, and a fade when the reader asks for reduced motion.

Decisions the user made, recorded here as fixed (10-Dec-26): v3 design from the tender dashboard; one blue top bar with the stage tabs and their sub-tabs, logo only, no app name; the sidebar holds every third-level choice (views, sections, filters by kind) with icons, labels, counts, sub-items, and can be collapsed; no tabs, segmented controls or nav rows inside a page; explanations behind an (i) icon; setup forms behind one Settings button that opens a sheet; no card inside a card; no maximum page width; every data table is the one shared table.

**Key Characteristics:**
- Navy stage bar, then a grey sidebar only on pages that have views; the page moves right by the sidebar's width.
- Page = title with (i), "Updated …", actions at the right, figures, then the table. No boxes around sections.
- Flat white surfaces with 1px hairlines; one floating shadow for popovers and sheets.
- Noto Sans for text, Manrope for figures, Geist Mono only for identifiers.
- 4px corners at most; circles stay circles (avatars, count badges, spinners).
- Springs with no bounce for anything that moves; press scales to 96% and springs back.

## Colors

A cool neutral palette with one working colour (navy), one chart colour (indigo) and three status colours.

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

### Named Rules
**The One Navy Rule.** Navy is the only colour that is not status or chart. A page section never gets a colour of its own.

**The Status Has A Word Rule.** Red, amber and green never appear alone: a red time says "Out of date", an amber badge says "Not approved". Every chart colour is named in a legend.

**The Normal Is Grey Rule.** A normal state is plain grey text. Only the exception gets a coloured badge.

## Typography

**Display Font:** Manrope (with Noto Sans, system-ui)
**Body Font:** Noto Sans (with system-ui)
**Label/Mono Font:** Geist Mono, for codes and identifiers only

**Character:** A plain, readable text face for dense tables and a rounder, heavier face for figures, so a number reads before its label. The base size is small (13px) because the screens are tables.

### Hierarchy
- **Headline** (600, 3rem, line 3.25rem, -0.025em): the large answers at the top of a dashboard. Rare.
- **Figure** (600, 2.125rem, -0.02em): the main number of a stat. Manrope at 800 where set with the `type-stat` role.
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

- **Top bar** (88px, full width, sticky): row one (48px) is the logo, the eight stage tabs with a sliding white underline, Connectors, then the account. Row two (40px, darker band) is the plant picker on Production and the sub-tabs of the chosen stage. The bar is always drawn, also on a stage with one page.
- **Sidebar** (232px; 56px rail when collapsed or below 768px): fixed under the top bar, only on pages that have views. Items have an icon, a label, an optional muted count or red badge, and nested sub-items behind a chevron. Ctrl+B or the Collapse button at its foot toggles it; the choice is kept per browser. The page and the bar's left edge slide with it (280ms ease-out; none with reduced motion).
- **Page:** 24px gutter (16px on phones). Order: back link if any, page header, figures row, then sections. A section is a title and its content, separated by space, never by a box.
- **Phones:** the sidebar stays an icon rail so the page keeps its width; the stage row scrolls sideways; tables scroll sideways with the first column pinned.

**The No Third Bar Rule.** Two rows of tabs in the top bar, then the sidebar. A third row of tabs, a segmented control or a row of view chips inside the page is not allowed.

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

### Stage bar
Navy, white text. Stages are 70% white, the chosen one full white and semibold with a 2px white underline that slides between stages on a spring (no bounce, 0.4s). Sub-tabs sit in the darker second row; the chosen one has a 15% white fill. The plant picker is a small segmented chip group; the chosen plant is white with navy text.

### Sidebar
Grey rail. Item 32px (sub-items 28px, smaller text, indented). Idle: grey text, grey icon, hover fill. Active: white surface with the card shadow, ink text, navy icon. Counts are muted tabular figures at the right; a red round badge replaces the count when something waits for action. Collapsed: icons only, labels as tooltips.

### Page header
Title at page size with an (i) button beside it when there is an explanation; "Updated …" in muted caption under it (red "Out of date" when stale); actions on the right, wrapping under on narrow screens. One primary action at most.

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

### Stat
Grey label, the figure in Manrope with tabular figures, optional unit and one-line note. A zero count is muted text, not a link; a non-zero count can link to its list.

### Empty and error
Empty is one grey line that says what will fill it. Error is a red note with Try again. One failed section never blanks the page.

### KGP Cards (a fixed look of their own)
The production card pages print as issued documents and do not use this system inside the card. Their look was approved by the MD on 18-Nov-26 and is fixed by `docs/KGP_4_Cards_Build_Spec.md` section 2.2 (Roboto 9pt, card blue `#1c3a6b`, every cell bordered, A4 landscape), scoped to `.kgp-card`. Only the chrome around the card uses this system. Kharagpur and Poly Park cards are never mixed.

## Do's and Don'ts

### Do:
- **Do** put every view switch of a page in the sidebar, with its row count.
- **Do** put explanations behind the (i) icon and setup forms behind the Settings sheet.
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
- **Don't** add a dark theme; the product is light only.
- **Don't** show the app's name or a tagline in the top bar; the logo is enough.
- **Don't** write that a machine is "free" or "idle"; its men "can be utilized for some other purposes".
