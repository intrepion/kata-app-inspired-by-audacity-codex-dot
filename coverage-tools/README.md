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
