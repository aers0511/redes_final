# Responsive NetSuite UX/UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make NetSuite's existing screens clearer and less crowded across mobile and desktop without removing actions or changing application behavior.

**Architecture:** Keep the existing vanilla HTML/CSS/JavaScript front end and shared `app.css`. First establish a reusable responsive overflow-menu pattern and use it for the approved Correo toolbar; then tune Drive, Logs, Chat, and shared dialogs using the same spacing and touch-target rules.

**Tech Stack:** HTML, CSS, browser-native `<details>/<summary>`, JavaScript ES modules, Node.js 18+.

**Spec:** `docs/superpowers/specs/2026-12-03-responsive-ux-ui-design.md`

## Global Constraints

- Preserve all existing features, controls, labels, and flows.
- Keep the existing palette, system font stack, light/dark themes, and 760 px mobile breakpoint.
- Do not add a framework, dependency, API, or backend change.
- Check viewport widths 320, 390, 760, 1024, and 1440 px.
- Provide touch targets of at least 44 × 44 px where the layout allows.
- Prevent page-level horizontal overflow; retain horizontal scrolling only inside content that needs it, such as logs tables.
- Keep controls keyboard-accessible with visible focus and meaningful accessible names.

## Review Focus

- **Narrow screens (320 px):** no toolbar, dialog, or page-level horizontal overflow. Verify in Task 4.
- **Breakpoint transition (760/761 px):** overflow menus switch between compact mobile and visible desktop actions without remaining in the wrong state. Verify in Task 1.
- **Dark theme:** action menus, dialogs, focus indicators, and text remain legible. Verify in Task 4.
- **Long or dynamic labels:** “Reanudar (N nuevos)” and long file/message titles do not overlap neighboring controls. Verify in Tasks 2–3.
- **Keyboard and touch:** menus open/close with native keyboard behavior, preserve usable focus, and controls remain easy to tap. Verify in Tasks 1 and 3.
- **Navigation settings:** theme, personalization, and sign-out stay anchored at the bottom of the desktop sidebar, remain under “Más” on mobile, and stay visible after a theme change. Verify in Task 3.

---

## File Map

- `public/index.html` — structure and semantic grouping for the existing section headers, toolbars, and chat controls.
- `public/css/app.css` — shared visual tokens, toolbar layout, mobile rules, touch targets, and dialog action wrapping.
- `public/js/app.js` — shared initialization and state behavior for responsive toolbar disclosure menus.
- `public/js/correo.js` — existing Correo action handlers and IDs to preserve.
- `public/js/drive.js` and `public/js/logs.js` — existing handlers to preserve; no logic changes are expected.
- `public/js/chat.js` — existing chat interactions to preserve; no logic changes are expected.

The project has no test files or test runner. Use the existing local app and browser for the visual/interaction checks below; do not add test tooling for this work.

### Task 1: Creating the shared toolbar pattern and compact Correo controls

**Files:**
- Modify: `public/index.html`
- Modify: `public/css/app.css`
- Modify: `public/js/app.js`

**Interfaces:**
- Produces the `details.toolbar-overflow` / `.toolbar-overflow-panel` markup and styles reused by responsive action groups.
- Produces `iniciarMenusDeAcciones(): void` in `public/js/app.js`; the “Otros” disclosure keeps its four secondary actions grouped at every width, adapts panel placement to the viewport, closes on breakpoint changes and after an action, and closes when changing app sections.
- Preserves the existing Correo control IDs: `correo-filtros-btn`, `correo-contactos`, `correo-cuenta`, `correo-actualizar`, and `correo-redactar`.

- [x] **Step 1: Reproduce the current crowded Correo header** in the local app at 390 px and 1280 px. Record the current positions of the title, search, protocol toggle, and action buttons before changing markup.
- [x] **Step 2: Group secondary Correo actions** in `public/index.html`. Keep IMAP/POP3 and “Redactar” directly visible; place “Filtros”, “Actualizar”, “Contactos”, and “Cuenta” in a native `<details>` disclosure with the visible label “Otros”. Give its panel the ID `correo-otros-panel`, and give the summary `role="button"`, `aria-controls="correo-otros-panel"`, and `aria-expanded="false"` so its accessible role and state are explicit. Preserve each action's existing ID, text, and button type.
- [x] **Step 3: Implement `iniciarMenusDeAcciones(): void`** in `public/js/app.js` and call it once from `arrancar()`. Use `(max-width: 760px)` to close open disclosures when crossing the breakpoint. Keep all four secondary actions inside the native disclosure at every width. Synchronize `aria-expanded` on each summary with its disclosure's `open` state. Close the active disclosure after its action is clicked; return focus to its summary unless the action opened a dialog. Close all toolbar disclosures when `cambiarVista()` changes sections.
- [x] **Step 4: Style the responsive Correo header** in `public/css/app.css`. On desktop, align title/search and the compact toolbar with consistent gaps while keeping the four secondary actions under “Otros”. On mobile, place title with “Redactar”, search at full width, and protocol selector with “Otros”; position the open panel so it overlays content rather than being clipped or hidden behind the view.
- [x] **Step 5: Verify Correo in the browser.** At 320, 390, 760, 761, and 1280 px, check that controls do not overlap, the page does not scroll horizontally, and the disclosure remains usable across the breakpoint. Use keyboard Enter/Space on “Otros” at mobile and desktop; verify all four existing actions remain named and operable, the menu closes after selection, the filter panel still opens, and Contactos/Cuenta still open their dialogs.
- [x] **Step 6: Check JavaScript syntax** with `Get-Content -Raw public\js\app.js | node --input-type=module --check`.

### Task 2: Improving Drive and Logs toolbars and content density

**Files:**
- Modify: `public/index.html`
- Modify: `public/css/app.css`

**Interfaces:**
- Follows the shared spacing and control rules from Task 1; retain direct action access and do not add another overflow menu unless the viewport requires it.
- Preserves the existing Drive IDs `drive-ruta`, `drive-filtro`, `drive-carpeta`, `drive-subir`, and `data-drive-vista`.
- Preserves the existing Logs IDs `logs-filtro`, `logs-pausa`, `logs-limpiar`, and `logs-exportar`.

- [x] **Step 1: Check the current Drive and Logs controls** at 390 px and 1280 px, including list/grid switching and the dynamic “Reanudar (N nuevos)” label.
- [x] **Step 2: Reflow the Drive header** in `public/index.html` and `public/css/app.css`. Keep route, search, list/grid selector, folder creation, and upload clearly grouped; retain visible labels and the primary upload action. Allow a second toolbar row on narrow screens instead of shrinking or clipping controls.
- [x] **Step 3: Reflow the Logs header** in `public/index.html` and `public/css/app.css`. Group title/status, search, pause, clear, and export controls with consistent spacing; let the toolbar wrap without clipping the dynamic pause label.
- [x] **Step 4: Improve narrow content layouts** in `public/css/app.css`. Keep file metadata truncation intentional and keep log-table horizontal scrolling inside `.tabla-scroll`, not on the page.
- [x] **Step 5: Verify Drive and Logs** at 320, 390, 760, 1024, and 1440 px. Confirm view switching, upload/folder dialogs, pause/resume, clear, and CSV export controls retain their existing IDs and behavior; confirm long file names and pause labels remain readable.

### Task 3: Improving navigation, entry screens, Chat controls, and shared dialogs

**Files:**
- Modify: `public/css/app.css`
- Modify: `public/js/app.js`
- Modify: `public/index.html` only if a semantic wrapper is needed; preserve existing control IDs.

**Interfaces:**
- Keeps desktop appearance/personalization/sign-out controls anchored at the bottom of the sidebar and visible after a theme change; preserves their mobile “Más” menu and keeps it open when the theme changes.
- Allows the desktop sidebar to collapse to icon-only controls and expand to show labels; leaves the existing mobile bottom navigation unchanged.
- Preserves the existing `chat-titulo-acciones`, `chat-lateral`, `chat-form`, `chat-fila`, and dialog markup and handlers.
- Does not move chat actions into a menu or remove direct access.

- [x] **Step 1: Inspect the navigation settings, login/name-entry forms, and Chat** at 320 px and 1280 px, including the longest title actions and a populated mobile conversation strip.
- [x] **Step 2: Keep entry forms usable** in `public/css/app.css`. Ensure login and initial-name forms fit within narrow viewports and text inputs remain at least 16 px on mobile to avoid Safari zoom.
- [x] **Step 3: Anchor navigation settings at the desktop sidebar bottom** in `public/css/app.css`. Keep theme, personalization, and sign-out in their existing group and preserve the mobile “Más” layout.
- [x] **Step 4: Keep navigation controls visible after theme changes** in `public/js/app.js`. Do not collapse the desktop settings group or close the mobile “Más” disclosure when the theme button is used; retain the existing mobile close behavior for other actions.
- [x] **Step 5: Adjust the Chat header and conversation strip** in `public/css/app.css`. Allow title actions to wrap cleanly; keep conversation chips horizontally scrollable within the sidebar and large enough to tap.
- [x] **Step 6: Adjust the message composer** in `public/css/app.css`. Keep the message input flexible, prevent attachment/camera/emoji/send controls from overlapping, and use 44 px touch targets where they fit.
- [x] **Step 7: Make shared dialog footers wrap** in `public/css/app.css` at narrow widths without changing dialog actions or their order.
- [x] **Step 8: Verify navigation, entry screens, Chat, and dialogs** at 320, 390, 760, and 1280 px. Confirm settings are at the desktop sidebar bottom and remain visible after a theme change; confirm mobile “Más” stays open after toggling theme. Test a long conversation title, a long message, keyboard focus, composer controls, and a dialog with multiple footer buttons. Confirm no controls are clipped or unreachable.
- [x] **Step 9: Add a desktop sidebar collapse toggle** in `public/index.html`, `public/js/app.js`, and `public/css/app.css`. The collapsed state shows icons only with accessible names and tooltips; the expanded state restores labels. Hide the toggle on mobile and reset to the existing bottom-navigation layout at the 760 px breakpoint.

### Task 4: Running the cross-view acceptance review

**Files:**
- No new files.
- Revisit: `public/index.html`, `public/css/app.css`, and `public/js/app.js` only for issues found in verification.

**Interfaces:**
- Consumes the completed changes from Tasks 1–3.

- [x] **Step 1: Start the app** with `npm start` and open the local UI in the browser.
- [x] **Step 2: Review all four sections** at 320, 390, 760, 761, 1024, and 1440 px. Check `document.documentElement.scrollWidth <= window.innerWidth`, except for intentional scrolling within mail lists or `.tabla-scroll`; verify the desktop sidebar can be expanded and collapsed.
- [x] **Step 3: Repeat the visual checks in both themes.** Confirm text, toolbar menus, selected states, dialog surfaces, focus rings, and icon-only sidebar controls remain legible.
- [x] **Step 4: Re-run JavaScript syntax checks** for every changed module and `git diff --check`; confirm there are no new dependencies or backend changes.
