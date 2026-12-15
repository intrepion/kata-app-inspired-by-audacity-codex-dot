# Authored-source coverage

From the repository root, using Node 22:

```sh
npm --prefix coverage-tools ci
cd coverage-tools
npx --no-install playwright install chromium --only-shell
cd ..
npm --prefix coverage-tools run coverage
```

The report instruments the three authored TypeScript runtime modules before compilation and
includes the shipped local HTTP server. Generated JavaScript is checked against fresh compiler
output, not counted as a second copy. The runner merges existing Node tests with actual browser
editing, transport, and WAV round-trip checks served only on loopback. It exercises the Web Audio
API in Chromium, not a physical audio device. Generated reports and staging never modify the app.
Set COVERAGE_OUTPUT to an existing or new output directory to save JSON coverage maps and a
summary; by default only the summary is printed. GitHub Actions writes the same table to the job
summary.

Coverage is report-only. The 85% line and 80% branch targets are shown for comparison; low coverage
does not fail the job. Assertion, browser, build, or measurement errors still fail the job. This
check does not build or deploy Pages and should not be marked required for the initial pilot.

For a local-only run with an existing Chromium installation, set
`CHROMIUM_EXECUTABLE` to its executable path. Leave it unset to use the pinned
Playwright browser as CI does.

## Remaining defensive branches

These branches stay in the coverage report. The browser suite checks the public
behavior rather than bypassing disabled controls or forcing internal state:

- `currentPosition` is called only while playing: Play calls Pause in that state,
  and the animation callback checks the state before evaluating the position.
  The animation callback's own early return would require a stale callback
  after Stop has canceled the scheduled frame.
- Edit and Export early returns are defensive. The editor already disables edit
  controls when busy or without a selection, and disables Export while decoding.
- The server's second, relative-path containment check is a backstop. It resolves
  a path under the preview root after rejecting dot-leading components and
  alternate separators; the suite checks that hidden paths are rejected.
