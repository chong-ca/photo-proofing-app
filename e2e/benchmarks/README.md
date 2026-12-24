# Upload queue benchmark (local)

Run from the repo root after building the shared package:

    npm run build:shared
    node --import tsx e2e/benchmarks/upload-queue.ts sample_albums

Optional final argument: `fresh`, `mixed`, or `finalize`.

The harness runs the same client queue used by Studio, with 12 real source JPEG files (101.1 MB in the local sample album), a simulated shared 200 Mbps uplink, 50 ms presign/PUT setup, 80 ms storage/API latency, and a three-slot ingest pool. Image decode and WebP generation at 480/960/1600 px use real Sharp operations. No S3/DB requests or production changes. Each setting runs twice in reverse order to limit warm-up and ordering bias. Reported p95 is the average of the two per-run 95th-percentile finalize durations (includes waiting for a server slot).

| Workers | Mixed retry (sec) | Mixed retry finalize p95 (sec) | Finalize-only retry (sec) | Finalize-only p95 (sec) |
|---:|---:|---:|---:|---:|
| 3 | 4.57 | 0.83 | 2.91 | 0.97 |
| 4 | 3.76 | 0.83 | 2.83 | 1.26 |
| 5 | 3.52 | 0.95 | 2.88 | 1.62 |
| 6 | 3.52 | 0.82 | 2.90 | 1.69 |

2026-12-24: mixed retries need PUT for 8 images and finalize only for 4. Finalize-only retries reuse all 12 original object keys. Every measured run completed 12/12 and made the expected number of PUT requests in the simulated transport.

Default: **5 workers if any PUT is needed; 3 if all images only need finalize.** Five workers are approximately 23% faster than three on the mixed workload; six offers no additional throughput. Three matches the server's three ingest slots and avoids finalize-only requests queuing unnecessarily. A separate exploratory fresh-upload run also plateaued at five/six workers (4.87 s average), but had local build/typecheck contention during other settings.

This is a local performance model, not a deployed load test. Actual Railway CPU, R2/S3 latency, connection bandwidth, and competing studios may change the optimum. Rebenchmark against a dedicated staging environment before treating the timings as a production SLA.

## E2E

    npm run db:up
    npm run test:e2e -- tests/upload-retry.spec.ts

Uses test-only database and bucket. The two Playwright scenarios inject initial HTTP 429 failures, retry from the Studio UI, then let real uploads/finalize complete and verify object/key reuse, concurrency and album photo names. They could not run on 2026-12-24 because PostgreSQL at localhost:5436 was inaccessible (Prisma P1001) and the Docker socket was denied. The matching frontend UI/hook tests did pass.
