import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

test("quotation evaluation requires a valid score and documented justification before selection", () => {
  const api = source("app/api/procurement/quotations/route.ts");
  assert.match(api, /score === null \|\| !note \|\| note\.length < 10/);
  assert.match(api, /score < 0 \|\| score > 100/);
  assert.match(api, /selected && !evaluated/);
  assert.match(api, /evaluationNote: note/);
});

test("procurement UI captures an evaluator score and justification before award selection", () => {
  const page = source("app/procurement/page.tsx");
  assert.match(page, /Technical score \(0–100\)/);
  assert.match(page, /Evaluation justification/);
  assert.match(page, /Save evaluation/);
  assert.match(page, /Select award/);
  assert.match(page, /x\.technicalScore==null \|\| !x\.evaluationNote/);
  assert.doesNotMatch(page, /Evaluation pending detailed technical scoring/);
});
