# perf

Headless benchmark for the spec's performance budget: 2,000 active marbles at 60 Hz.

```sh
npm run perf                 # warm up, time 300 ticks, print mean / p50 / p95 / max
npm run perf -- --slow-ms 20 # test flag: busy-wait 20 ms in every timed tick; must fail
npm run perf -- --p95-ms 10  # try a different budget without editing budget.json
```

`fixtures/2000-marbles.json` drops 192 marbles a second from 48 tier-3 Sources (loaded with
`maxSources: 48`) over eight zigzag ramp layers into four Bins. Inflow is far higher than the Bins
drain, so the Sim's `maxActiveMarbles` cap (2,000) stays full while ticks are timed. The run fails if
fewer than `minActiveMarbles` are in play, so the fixture can't silently get easier.

## Budget

`budget.json` holds the gate: p95 tick time over the timed ticks, with one retry because CI runners
are noisy. In GitHub Actions the numbers also go to the job summary.

The issue's first guess was 8 ms p95 (the 16.6 ms frame minus room for rendering). Measured numbers
for the deterministic Rapier build at the 2,000-marble cap:

| Where | Mean | p95 |
| --- | --- | --- |
| 4-core cloud container, Node 22 (development) | 7.5–8.6 ms | 8.7–12.4 ms |
| GitHub `ubuntu-latest` | see the CI job summary | |

8 ms would fail every run, so the gate is 16 ms: a tick must fit in one 60 Hz frame at 2,000 marbles.
That still catches a 1.5–2x regression in the sim. Tighten it once a few weeks of CI numbers exist.
