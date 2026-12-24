import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

test("contract creation requires state approval, approved requisition and selected evaluated quotation", () => {
  const api = source("app/api/procurement/contracts/route.ts");
  assert.match(api, /\["SUPER_ADMIN","STATE_COORDINATOR"\]/);
  assert.match(api, /FOR UPDATE/);
  assert.match(api, /r\[0\]\.status!==\"APPROVED\"/);
  assert.match(api, /q\.\"evaluated\"=TRUE AND q\.\"selected\"=TRUE/);
  assert.match(api, /AMOUNT_MISMATCH/);
  assert.match(api, /PROCUREMENT_CONTRACT_CREATED/);
  assert.match(api, /isStateWideRole/);
});

test("goods receipt checks active contract, cumulative quantity, strict date and audit", () => {
  const api = source("app/api/procurement/goods-receipts/route.ts");
  assert.match(api, /parseStrictDate\(b\.receivedDate\)/);
  assert.match(api, /\[\"ACCEPTED\",\"PARTIAL\",\"REJECTED\"\]/);
  assert.match(api, /FOR UPDATE OF c/);
  assert.match(api, /c\[0\]\.status!==\"ACTIVE\"/);
  assert.match(api, /alreadyReceived\+quantity>c\[0\]\.orderedQuantity/);
  assert.match(api, /PROCUREMENT_GOODS_RECEIVED/);
  assert.match(api, /canAccessLga\(a\.user\.role,a\.user\.lgaId,c\[0\]\.lgaId\)/);
});

test("receipt-to-school-asset registration enforces accepted condition, exact quantity, LGA and duplicate prevention", () => {
  const api = source("app/api/procurement/asset-registrations/route.ts");
  assert.match(api, /authorizeApi\(\"procurement\.read\"\)/);
  assert.match(api, /authorizeApi\(\"procurement\.manage\"\)/);
  assert.match(api, /\[\"ACCEPTED\",\"PARTIAL\"\]/);
  assert.match(api, /quantity!==Number\(receipt\.quantityReceived\)/);
  assert.match(api, /school\.lgaId!==receipt\.lgaId/);
  assert.match(api, /ALREADY_REGISTERED/);
  assert.match(api, /PROCUREMENT_RECEIPT_REGISTERED_AS_ASSET/);
});

test("procurement-to-asset registration is exposed as a separate workflow and does not alter dashboard summaries", () => {
  const page = source("app/procurement/asset-registrations/page.tsx");
  const dashboard = source("app/dashboard/dashboard-client.tsx");
  assert.match(page, /Goods receipt to school asset registration/);
  assert.match(page, /Register accepted goods/);
  const procurementPage = source("app/procurement/page.tsx");
  assert.match(procurementPage, /Quantity received<input required type="number" min="1" step="1"/);
  assert.doesNotMatch(procurementPage, /Quantity received<input required type="number" min="0\.01" step="0\.01"/);
  assert.doesNotMatch(dashboard, /financeSummary|procurementSummary|financeTotals|procurementTotals/i);
});
