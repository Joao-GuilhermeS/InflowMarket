---
name: frontend-ux
description: Design and implement React/TypeScript frontend changes in InflowMarket. Use for screens, forms, dashboards, responsive behavior, accessibility, interaction design, or frontend usability reviews.
---

# Frontend UX for InflowMarket

1. Inspect the target screen and one nearby example. Reuse existing layout, controls, Tailwind conventions, and installed component libraries before adding abstractions or dependencies.
2. Keep the primary task obvious. Use concise labels and clear hierarchy; preserve existing product language and business workflows.
3. Check responsive layouts, keyboard operation, visible focus, semantic labels, contrast, and appropriate loading, empty, error, and success states.
4. Preserve data handling and permissions. Do not silently hide failures or change business rules as a visual shortcut.
5. Validate only the changed surface: run the relevant frontend lint/build script and, when available, the focused Playwright test. Report any validation that could not run.

Prefer small, consistent changes over a visual redesign unless the request explicitly asks for one.
