import { performance } from 'node:perf_hooks';

const BASE_URL = process.env.BENCH_URL || 'http://127.0.0.1:3000';
const CONCURRENCY = Number(process.env.BENCH_CONCURRENCY || 20);
const TOTAL_REQUESTS = Number(process.env.BENCH_REQUESTS || 200);

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Math.round(sorted[idx] * 100) / 100;
}

async function runHealthBenchmark() {
  const latencies = [];
  let okCount = 0;
  let errorCount = 0;
  const startAll = performance.now();

  let issued = 0;
  async function worker() {
    while (issued < TOTAL_REQUESTS) {
      issued += 1;
      const t0 = performance.now();
      try {
        const res = await fetch(`${BASE_URL}/api/health`);
        if (res.ok) {
          okCount += 1;
          await res.json();
        } else {
          errorCount += 1;
        }
      } catch {
        errorCount += 1;
      } finally {
        latencies.push(performance.now() - t0);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const elapsedMs = performance.now() - startAll;
  latencies.sort((a, b) => a - b);

  const report = {
    target: `${BASE_URL}/api/health`,
    concurrency: CONCURRENCY,
    totalRequests: TOTAL_REQUESTS,
    okCount,
    errorCount,
    totalDurationMs: Math.round(elapsedMs * 100) / 100,
    rps: Math.round((okCount / (elapsedMs / 1000)) * 100) / 100,
    latencyMs: {
      min: percentile(latencies, 0),
      p50: percentile(latencies, 50),
      p95: percentile(latencies, 95),
      p99: percentile(latencies, 99),
      max: latencies.length ? Math.round(latencies[latencies.length - 1] * 100) / 100 : 0,
    },
  };

  console.log(JSON.stringify(report, null, 2));
}

runHealthBenchmark().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
