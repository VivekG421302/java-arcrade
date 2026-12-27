# Adding a course

`src/courses/registry.ts` is the list behind the start page (`/`), the course switcher and Alt+O.
There are two kinds of course. Pick one first.

| | Content course | Standalone module |
| --- | --- | --- |
| Use it when | lessons are markdown with gated module tests | it has its own screens and logic (like DevOps) |
| Has a `CourseId` | yes | **no, never** |
| Registry list | `CONTENT_COURSES` | `MODULES` |
| Route | `/course/<id>` (automatic) | your own, such as `/devops` |

## Content course

The registry entry covers the start page, the switcher and the course settings. The content pipeline
still needs the other steps below. The example id is `go`.

1. **Id:** add `'go'` to `CourseId` in `src/lib/content.ts`. The type check now fails until step 2 is done.
2. **Registry:** add `go: { blurb, icon, status, meta }` to `CONTENT_COURSES`. Its position is its position on screen.
   - `status` is `'live'` or `'in-progress'`.
   - `meta.off` must be an unused multiple of 100 (Supabase offset), and `meta.sfx` an unused suffix.
     Both decide where progress is saved, so **never change them after release**.
3. **Lessons:** write `content/go/roadmap.md` (rules in `content/authoring-rules.md`).
4. **Build:** in `scripts/build-content.mjs`, parse it with a new id prefix (`parseRoadmap('content/go/roadmap.md', 'go')`)
   and add `go` to the `content.json` write. Section ids must be unique across courses.
5. **Tests:** add `GO_TESTS` to `src/lib/tests.ts` and to `testsFor`.
   **The type check does not catch this: without it, the course shows the Java tests.**
6. **Diagrams:** add the roadmap to `verify:diagrams` in `package.json`.

Only if the course needs them:

- **Code IDE** (`ide: true`): a runner for `meta.lang`, a starter in `SCRATCH`, and its own prefix in the
  `code:` key in `src/components/Workspace.tsx`. **Without the prefix it overwrites Java's saved code.**
  If the course has no runner, set `ide: false`.
- **Exercises:** `content/exercises/go/` and a `go` entry in the `exercises` object in the build script.
- **Hands-on screen:** add `tool: { label, path, icon }` to the registry entry and the route to `src/App.tsx`.

## Standalone module

1. Put the code in `src/courses/<name>/`.
2. **Route:** add `<Route path="<name>/*" element={<NameEntry />} />` to `src/App.tsx`, beside `devops/*`
   (outside `<Layout>`). The entry component needs its own `<Suspense>` and error boundary; copy
   `src/courses/devops/Entry.tsx`.
3. **Registry:** add an entry to `MODULES`: `id`, `name`, `path`, `icon`, `blurb`, `status`, `unit`
   (plural, such as `stages`), `summary` and `progress()`. `progress()` only reads the module's own saved data.
4. **Home button:** link your top bar's home to `/`.

The switcher entry, the start page row, Continue and keeping the code IDE closed all follow from step 3.

## Landing page demo (optional)

Add the course to `HERO` in `scripts/landing-shots.py` (what to look at, what to click) and run it. It captures the
real screens and records their positions in `src/pages/demoShots.json`. Then add its three captions to `SAYS` and its
colour to `ACCENT` in `src/pages/landingFx.tsx`. **Rerun the script whenever those screens change.**

## Check

```bash
npm run build && npm run verify:devops && npm run verify:gha && npm run verify:dw \
  && npm run verify:mule && npm run verify:python && npm run verify:diagrams
```

Then, in a browser: the course shows on `/` and in the switcher, its route survives a reload,
and it fits a 390 px screen at 150% text.
