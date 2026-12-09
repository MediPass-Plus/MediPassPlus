# ADR-0016: Frontend visual identity and shared design tokens

- **Status:** **Accepted** (2026-12-07). The team accepted this standard; it is binding for every
  frontend change from that date.
- **Date:** 2026-12-07
- **Affects:** `frontend/src/styles/`, the application shell, every frontend pull request, the
  open record PRs #85, #86 and #87, and `AGENTS.md`'s frontend status

## Context

The frontend is leaving the welcome-page scaffold. Three open record PRs (#85 diagnosis and
prescription form, #86 doctor and patient history views, #87 report upload and view) independently
arrived at the same visual language:

- primary `#1a56db`, borders `#d7dbe0` / `#b8bec6`, error `#fee4e2` / `#b42318`, success `#d1fadf` /
  `#05603a`, warning `#fef3c7` / `#92400e`;
- spacing of `0.5`, `0.75` and `1rem`, radii of `0.25` and `0.5rem`;
- the same 1rem headings and 0.875rem metadata;
- `Inter` first in the font stack, inherited from the welcome page's `:host`.

The values agree, but there is no shared source:

1. `frontend/src/styles.scss` is empty and each component repeats literal hex values and sizes.
2. The typeface is inherited from `app.html`, the temporary Angular welcome page. Replacing that
   shell would silently remove the font.
3. The palette has already drifted: #86 uses `#f5c2c0` for a refusal border and #87 adds `#e5e7eb` /
   `#111827` for a secondary button.
4. Six modules still need screens: accounts, booking, visit access, records, privacy/audit and
   staff/admin. Copying the literals into each one guarantees more drift and makes an accessibility
   review depend on every author remembering the same rules.

No existing decision covers the frontend identity. ADR-0008 and ADR-0012 cover the API reference,
not the application UI. The requirements require a responsive Angular application but do not name a
palette, so the team has to choose one and keep it consistent.

## Decision

1. **One MediPass+ identity.** Clinical blue is the primary action color; neutral gray surfaces carry
   the content; green, red, amber and sky are reserved for success, danger, warning and information.
   The theme is light. Dark mode is explicitly out of scope until a separate decision.

2. **One token source.** `frontend/src/styles/_tokens.scss` defines the raw palette, type scale,
   spacing, radii, shadows, motion and control height. It exposes semantic aliases as CSS custom
   properties on `:root` (`--mp-color-primary`, `--mp-color-text`, `--mp-space-4`,
   `--mp-radius-md`, ...). Components consume the semantic aliases, never a raw hex value. Changing a
   token changes every screen at once.

3. **One type system.** The stack is `Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
   Helvetica, Arial, sans-serif`. No web font is downloaded: a privacy-first medical application
   should not add a third-party request just to render text, and the platform UI font is the
   documented fallback. The scale is 0.75 / 0.875 / 1 / 1.125 / 1.25 / 1.5 / 2rem with a 1.25 tight
   and 1.5 normal line height.

4. **One spacing and shape scale.** Spacing is 4px based (`0.25`, `0.5`, `0.75`, `1`, `1.25`, `1.5`,
   `2`, `2.5`, `3`, `4rem`). Radii are 2, 4, 8, 12px and a pill. Components may choose a step, but
   they may not invent an arbitrary pixel value for routine padding, gaps or corners.

5. **Shared component classes.** `frontend/src/styles/_components.scss` owns the common building
   blocks: `.mp-page-header`, `.mp-button` (primary, secondary, ghost, danger, small, block),
   `.mp-field` and `.mp-field__control`, `.mp-alert` (success, danger, warning, info), `.mp-card`,
   `.mp-badge`, `.mp-table`, `.mp-stack` and `.mp-cluster`. A component may add layout styles, but
   the palette, type, spacing, radii and states come from these classes or the semantic tokens.

6. **States and accessibility are part of the identity.** Every interactive control has hover,
   active, `:focus-visible` and disabled states. Focus is a visible two-pixel outline with a
   three-pixel soft ring on form controls. Primary controls are at least 2.75rem (44px) high; the
   compact button variant is 2.25rem (36px) and is reserved for dense secondary actions. Status is
   never conveyed by color alone: alerts carry text and a role, badges carry a label, and form errors
   are linked with `aria-describedby`. The base layer also honours `prefers-reduced-motion`.

7. **The shell belongs to the identity.** The Angular welcome page is replaced by a MediPass+ shell
   with a skip link, brand header, primary navigation and footer. The `/design-system` route is the
   living reference for tokens and classes. It is a developer reference, not a product feature, and
   may later move behind a development-only guard. Product routes replace the current redirect as
   they are built.

8. **Adoption is mandatory for new work.** A new screen uses the tokens and shared classes from its
   first commit. A component stylesheet with a raw hex value, a one-off font stack or an arbitrary
   spacing value is a review finding. The open record PRs #85, #86 and #87 adopt the tokens when they
   rebase; their current literal values are the reason this record exists.

9. **Governance.** A new semantic token or a change to an existing one needs an amendment to this
   ADR. A screen may not introduce a private palette. A future dark theme, a component-library
   package or a remote font is a new decision, not an implementation detail.

## Consequences

- The application has one visual language and one place to change it. Reviewers can reject a raw
  hex value or an inaccessible state without reopening the design debate.
- The three open record PRs need a small stylesheet refactor before merge. The behaviour and the
  component tests do not change; only the style source does.
- The shared classes are global, so they are available to every standalone component without an
  import. Component styles remain encapsulated for layout.
- No package is added, no backend contract changes and no migration is needed. The initial CSS
  bundle grows by the token and component layer (a few kilobytes).
- The identity is deliberately small. It does not invent product screens, a logo system, dark mode or
  a marketing site; those need their own tickets and, where they change this decision, their own ADR.
- The ADR is **Accepted** (2026-12-07). The code in this branch is the reference implementation and
  the standard is binding for new frontend work.

## Review and expiry

Revisit this decision when any of the following happens:

- a dark theme or a user-selectable theme is requested;
- a component library or a CSS framework is proposed;
- a remote font or an icon package is proposed;
- the product grows a second application surface (for example a patient mobile app).

Otherwise the record stays in force. The acceptance is recorded in the ADR index; a change to this
decision needs a new record or an amendment.
