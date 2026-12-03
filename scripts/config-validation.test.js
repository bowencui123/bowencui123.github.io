import test from "node:test";
import assert from "node:assert/strict";
import { loadConfigs, validateConfigs } from "./config-validation.js";
import { parseConfig } from "../src/utils/parseConfig.js";

test("current configuration and asset references are valid", () => {
  assert.deepEqual(validateConfigs(loadConfigs()), []);
});
test("JSONC supports comments without corrupting strings", () => {
  const source = '{ // heading\n "url": "https://example.com/*keep*/", /* note */ "value": 1 }';
  assert.equal(parseConfig(source, "theme.jsonc", true).url, "https://example.com/*keep*/");
  assert.throws(() => parseConfig(source, "content.json"), /content.json:1:/);
  assert.throws(() => parseConfig('{"value":}', "broken.json"), /broken.json:1:/);
});
test("missing required fields report their file and location", () => {
  const config = loadConfigs();
  delete config["hero.json"].primaryLinks;
  assert.match(validateConfigs(config).join("\n"), /hero.json.*primaryLinks/);
});
// Generic chart-template previews attached to the site's first two publications, so the
// template rules below are exercised without depending on any particular site content.
function withSamplePreviews(config) {
  const [first, second] = config["publications.json"];
  const narrative = {
    name: "Sample paper", category: "SAMPLE · TEST", takeaway: "A sample takeaway.",
    headline: "Sample headline", intro: "A short introduction.", method: "A short method description.",
    figure: first.image, figureCaption: "Sample figure", steps: [{ title: "Step", text: "A sample step." }],
  };
  const results = {
    highlight: "1st", highlightLabel: "Sample", highlightContext: "Sample context.",
    resultTitle: "Sample results", resultNote: "Sample note.", source: "https://example.com/paper",
    sourceLabel: "Table 1", footnote: "Sample footnote.",
  };
  config["publication-previews.json"] = {
    ...config["publication-previews.json"],
    [first.id]: { template: "comparison", ...narrative, ...results,
      rows: [{ label: "Dataset A", referenceLabel: "Baseline", reference: "0.80", value: "0.85" }] },
    [second.id]: { template: "budget", ...narrative, ...results,
      rows: [{ label: "10%", value: "0.70", secondary: "0.75" }],
      ablationRows: [{ label: "Variant A", value: "0.60", secondary: "0.65" }] },
  };
  return { config, comparison: first.id, budget: second.id };
}

test("sample chart-template previews are valid", () => {
  assert.deepEqual(validateConfigs(withSamplePreviews(loadConfigs()).config), []);
});
test("duplicate publication IDs and unknown preview IDs are rejected", () => {
  const { config, budget } = withSamplePreviews(loadConfigs());
  config["publications.json"][1].id = config["publications.json"][0].id;
  const errors = validateConfigs(config).join("\n");
  assert.match(errors, /duplicate ID/);
  assert.match(errors, new RegExp(`${budget}: no publication`));
});
test("publications without custom previews are valid", () => {
  const config = loadConfigs();
  config["publication-previews.json"] = {};
  assert.deepEqual(validateConfigs(config), []);
});
test("paper and code links are optional, and projects accept a paper action", () => {
  const config = loadConfigs();
  delete config["publications.json"][0].link;
  config["publications.json"][0].code = "https://github.com/example/repo";
  config["projects.json"][0].action = "paper";
  assert.deepEqual(validateConfigs(config), []);
  config["publications.json"][0].code = "not-a-url";
  assert.match(validateConfigs(config).join("\n"), /publications.json\/0\/code/);
});
test("citation snapshot must point at existing publications", () => {
  const config = loadConfigs();
  config["citations.json"].papers = { "no-such-paper": 3 };
  assert.match(validateConfigs(config).join("\n"), /citations.json\/papers\/no-such-paper: no publication/);
});
test("missing assets and invalid chart values are rejected", () => {
  const { config, comparison } = withSamplePreviews(loadConfigs());
  config["publication-previews.json"][comparison].rows[0].value = "2";
  const errors = validateConfigs(config, () => false).join("\n");
  assert.match(errors, /asset not found/);
  assert.match(errors, /rows\/0\/value/);
});
test("layout-specific fields and unknown keys are checked", () => {
  const { config, budget } = withSamplePreviews(loadConfigs());
  delete config["publication-previews.json"][budget].ablationRows;
  assert.match(validateConfigs(config).join("\n"), /ablationRows: required/);
  config["education.json"].enable = true;
  assert.match(validateConfigs(config).join("\n"), /additionalProperty.*enable/);
});

test("fixed templates support minimal basic, narrative and legacy layout configs", () => {
  const { config, comparison } = withSamplePreviews(loadConfigs());
  const original = config["publication-previews.json"][comparison];
  config["publication-previews.json"][comparison] = { template: "basic", abstractExpanded: true };
  assert.deepEqual(validateConfigs(config), []);
  config["publication-previews.json"][comparison] = {
    template: "narrative", takeaway: original.takeaway, intro: original.intro,
    headline: original.headline, method: original.method, figure: original.figure,
    figureCaption: original.figureCaption, steps: original.steps,
    blendFigureBackground: false, labels: { idea: "Research question" },
  };
  assert.deepEqual(validateConfigs(config), []);
  delete config["publication-previews.json"][comparison].figure;
  assert.match(validateConfigs(config).join("\n"), /figure: required for narrative/);
  config["publication-previews.json"][comparison] = { ...original, layout: original.template };
  delete config["publication-previews.json"][comparison].template;
  assert.deepEqual(validateConfigs(config), []);
});
test("poster PDFs must exist under public/", () => {
  const config = loadConfigs();
  config["publications.json"][0].poster = "/posters/Missing_Poster.pdf";
  assert.match(validateConfigs(config).join("\n"), /publications.json\/0\/poster: file not found/);
  config["publications.json"][0].poster = "/posters/notes.txt";
  assert.match(validateConfigs(config).join("\n"), /publications.json\/0\/poster/);
});
test("Hugging Face links must point to huggingface.co", () => {
  const config = loadConfigs();
  config["publications.json"][0].huggingface = "https://example.com/datasets/x";
  assert.match(validateConfigs(config).join("\n"), /publications.json\/0\/huggingface/);
  config["publications.json"][0].huggingface = "https://huggingface.co/papers/2611.02752";
  assert.deepEqual(validateConfigs(config), []);
});
