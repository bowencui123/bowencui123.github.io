import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

test("Scholar markdown rows give per-paper citation counts", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: "custom", optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const { parseProfileMarkdown, normalizeTitle } = await server.ssrLoadModule("/src/utils/scholarProfile.js");
    const markdown = [
      "| [Title](https://scholar.google.com/x) | Cited by Cited by | [Year](https://scholar.google.com/y) |",
      "| --- | --- | --- |",
      "| [Do large language models understand performance optimization?](https://scholar.google.com/a) B Cui, T Ramesh arXiv, 2025 | [10](https://scholar.google.com/c) | 2025 |",
      "| [HPC-Bench: A Comprehensive Benchmark](https://scholar.google.com/b) B Cui, J Yin arXiv, 2026 |  | 2026 |",
    ].join("\n");
    const profile = parseProfileMarkdown(markdown);
    assert.equal(profile.papers[normalizeTitle("Do Large Language Models Understand Performance Optimization?")], 10);
    assert.equal(profile.papers[normalizeTitle("HPC-Bench: A Comprehensive Benchmark")], 0);
    assert.equal(Object.keys(profile.papers).length, 2);
    assert.equal(parseProfileMarkdown("no table here"), null);

    const { citationsPerYear } = await server.ssrLoadModule("/src/utils/semanticScholar.js");
    const years = citationsPerYear([
      { citations: [{ year: 2026 }, { year: 2026 }, { year: 2024 }, { year: null }] },
      { citations: [{ year: 2026 }] },
      { citations: [] },
    ]);
    // years without citations inside the range are kept as zero; unknown years are skipped
    assert.deepEqual(years, [{ year: 2024, count: 1 }, { year: 2025, count: 0 }, { year: 2026, count: 3 }]);
    assert.deepEqual(citationsPerYear([]), []);
  } finally {
    await server.close();
  }
});
