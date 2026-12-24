# Design

One visual system for every app we build. It comes from our ERP and is now the CRM's look too. Start every new screen or project here. A page that needs something different adds a note under **Variants** at the end; it doesn't invent a second style.

## Principles

1. **Copy, don't invent.** New UI starts from these tokens and patterns. No themed costumes (patterns, ornaments, condensed display fonts, mood colours) in a work app.
2. **Calm by default.** Grey page, white panels, hairline borders, one accent colour. Hierarchy comes from size, weight and space, not decoration.
3. **Colour means "act on this".** Only states that need someone (overdue, failed, missed, pending) get colour. Settled states (active, paid, issued) stay grey.
4. **Three weights only:** 400 for text, 500 for labels and emphasis, 600 for titles and figures.
5. **Check before shipping:** screenshots at 1440 and 390 wide, in light and dark (and Hindi where the app has it). Nothing runs off the screen.

## Colour

Defined once as CSS variables on `:root`, with a `.dark` set under the same names. Pages use the variables, never raw hex values.

| Role | Light | Dark | Use |
| --- | --- | --- | --- |
| Page | `#f5f6f8` | `#12131c` | App background |
| Surface | `#ffffff` | `#1a1b27` | Panels, tables, forms, sidebar, top bar |
| Elevated | `#f7f8fb` | `#242536` | Table heads, hover rows, soft controls |
| Text | `#1b2030` | `#f3f4f8` | Body and titles |
| Secondary | `#4a5164` | `#d5d8e4` | Supporting text, nav items |
| Muted | `#656b7b` | `#a3a8ba` | Labels and hints (lightest grey that passes AA) |
| Line | `#e7e9ee` | `#2e3044` | Borders |
| Line soft | `#f0f1f4` | `#25273a` | Row dividers inside a panel |
| Accent | `#5b5bd6` | `#8b8bf2` | Primary buttons, current nav item, links, focus |
| Accent hover | `#4949c4` | `#a3a3f6` | Primary button hover |
| Accent subtle | `#eeeefe` | `#2a2a4a` | Current nav item fill |
| Success | `#047b56` on `#e6f4f0` | `#34d399` on `#1e3537` | Answered, converted, won |
| Warning | `#a55a05` on `#fbf1e6` | `#fbbf24` on `#3a3227` | Pending, awaiting, no next step |
| Danger | `#cf2121` on `#fce9e9` | `#f87171` on `#392731` | Overdue, missed, failed |
| Info | `#2060eb` on `#e9effd` | `#60a5fa` on `#242e45` | Draft, informational |
| Focus ring | `rgba(91,91,214,.28)` | `rgba(139,139,242,.35)` | 2px ring around a focused input |

Charts: series 1 `#5b5bd6`, series 2 `#c4621a` (a colour-blind-safe pair), then `#2f8fb0` and `#6b7f2a`. In dark mode: `#7a7aeb`, `#d9762e`, `#3ea6c6`, `#8a9e42`. An ageing scale uses one hue, darker for later.

## Type

- **Face:** Inter for everything, including figures. Add Noto Sans Devanagari as the fallback when the app has Hindi. IBM Plex Mono only for code.
- **Body:** 14px / 1.5, with `font-feature-settings: "cv11"`.
- **Scale:** page title 22px/600 (tracking -0.015em) · section heading 15–16px/600 · body 14px · small 13px · label 12px · nav section label 10px/600, uppercase, tracking 0.08em.
- **Figures:** big numbers 26px/600; use `tabular-nums` only in tables and figure blocks, never on the whole body (it gives Inter's hyphens a fixed width).

## Shape and space

- Radius: controls 6px, panels 10px, menus 8px, badges full pill.
- Borders: 1px Line. No shadows on panels. Menus and popovers get one soft shadow.
- Content width up to 76–90rem, page padding 24px (16px on phones).
- Panel padding 20px. Table cells 11px × 14px; table head 8px × 14px.

## Shell

- **Sidebar:** 240–248px, white, right border. Logo and app name at the top in a 56px row. Small uppercase section labels. Items are 13px Secondary with a 16px icon (stroke 1.6, or 2 when current). The current item has an Accent subtle fill, Accent text and a 2.5px Accent bar on the left (`box-shadow: inset 2.5px 0 0`). Counts sit in a small grey pill. On phones the sidebar slides in over a 30% dark overlay.
- **Top bar:** 48px, sticky, Surface at 90% with a backdrop blur, bottom border. Left: a breadcrumb (`Dashboard / Leads / #12`, the last part in Text, the others Muted links). Right: a compact search (32px high, ⌘K or Ctrl K hint), theme toggle, notifications, settings, then a 28px avatar circle in Accent with the name (13px) and role (11px). On phones the breadcrumb hides and the search shrinks.
- **Page header:** title and a one-line subtitle (13px Muted) on the left, actions on the right, with the primary action last.

## Components

- **Buttons:** 36px high (32px small), 6px radius, 14px/500. Primary: Accent fill with white text and a hairline shadow. Secondary: Surface with a Line border. Ghost: text only with an Elevated hover. One primary button per area.
- **Inputs and selects:** 36px high, Surface, Line border. On focus the border turns Text colour and gets the 2px focus ring. Selects use a thin chevron drawn 12px from the right edge, with 36px of right padding.
- **Badges:** pill, 22px high, 12px/500, a subtle fill, a border of the text colour at 15%, and a 6px dot before the label. Neutral badges have a grey dot.
- **Tables:** inside a panel. The head row uses Elevated with 12px/500 Muted labels. Rows are divided by Line soft and hover to Elevated. Numbers are right-aligned and tabular.
- **Figure strip:** figures share one bordered box, separated by 1px lines (`gap: 1px` over a Line background). Each cell shows a label (13px Muted), the value (26px/600) and a hint (12.5px Muted).
- **Segmented control:** an Elevated track with a white selected segment that has a Line border.
- **Empty state:** one Muted sentence centred in the panel, plus at most one action.
- **Sign-in:** two columns on laptops. On the left a soft indigo gradient (`#f5f5fb → #ebeaf8 → #e0dff3`) with a faint 40px grid, the logo, a large headline (about 44px/600, tracking -0.035em) and a quiet sample card. On the right, the form on white. On phones only the form shows, under a small logo.

## Motion

Only colour and background transitions, at 120–150ms. No fade-ins on scroll. Buttons move down 1px on press. Everything respects `prefers-reduced-motion`.

## Accessibility

Text meets AA on its background (Muted is the lightest text grey allowed). Every control shows a 2px Accent focus outline. Tap targets are at least 36px on laptops and 44px on phones. Icons next to visible text are hidden from screen readers; icon-only buttons have a label.

## In this repo

| Piece | Where |
| --- | --- |
| Tokens (light and dark) | `frontend/app/globals.css` (`:root` and `.dark`) |
| Tailwind names for the tokens | `frontend/tailwind.config.js` (`bg-page`, `bg-surface`, `bg-surface-elevated`, `text-primary/secondary/muted`, `border-border`, `bg-accent`) |
| Buttons, inputs, badges, panels | `.btn btn-primary/secondary/ghost`, `.input`, `.badge badge-success/warning/error/info/neutral`, `.panel` in `globals.css` |
| Page header | `.page-header`, `.page-title`, `.page-subtitle`, `.page-body` |
| Shell | `components/Sidebar.jsx` (nav, `breadcrumbFor`), `components/TopBar.jsx`, `components/Layout.jsx` |
| Sign-in | `components/AuthShell.jsx` and the `.auth-*` rules |
| Charts | `components/dashboard/chartTheme.js` |
| Hindi labels | `frontend/lib/i18n/hi.cjs`, keyed by the English text |

Tailwind's `font-semibold` is mapped to 500 and `font-bold` to 600 in `tailwind.config.js`, which keeps the three-weight rule. Gray, slate and zinc map to the cool greys above, and blue, indigo and violet map to the indigo scale, so stock Tailwind colour classes stay on the system.

## Using it in a new project

1. Copy the `:root` and `.dark` token blocks from `frontend/app/globals.css`, along with the Inter and Noto Sans Devanagari font import.
2. Map the tokens to your framework's names (Tailwind `theme.colors`, or `@theme inline` in Tailwind 4) rather than hard-coding hex values.
3. Build the shell first (sidebar, top bar, page header), then the tables and forms.
4. Check the screenshots at 1440 and 390, in light and dark, before the first PR.

## Variants

**Manager themes.** The one exception to "no themed costumes", added at GSF's request so a manager can pick a livelier look. Five themes (Sakura, Starry night, Ocean sunset, Garden, Winter) plus "Surprise me", picked from icons in the top bar.

- Only for the manager role, and only for the user who picked it: the choice is kept in this browser under `gsf-fun-theme:<userId>`. Everyone else, and the sign-in pages, always get the standard look.
- All the styling sits in `frontend/app/fun-themes.css` under `html[data-fun-theme]`, so with no theme picked none of it applies. Don't use those classes or variables anywhere else.
- The greeting banner and the short falling animation (about 5 seconds, skipped with reduced motion) show only on the manager dashboard. Other pages get the colours only.
- The moon or sun button, or clicking the active theme again, returns to the standard light or dark look.
- Text keeps AA contrast in every theme; dialogs stay solid.
