import test from "node:test";
import assert from "node:assert/strict";
import { storeSuffix } from "../netlify/lib/store.mjs";

const request = (prefix = "") =>
  new Request(`https://${prefix}winniecavapoo.netlify.app/.netlify/functions/api`);

test("pull requests get separate demo logs when the function lacks a deploy ID", () => {
  assert.equal(storeSuffix(request("deploy-preview-46--"), {}), "-pr-46");
  assert.equal(storeSuffix(request("deploy-preview-47--"), {}), "-pr-47");
  assert.equal(storeSuffix(request("deploy-preview-46--"), { DEPLOY_ID: "build" }), "-build");
  assert.equal(storeSuffix(request("branch--"), {}), "-local");
});

test("live requests and background jobs retain their original storage", () => {
  assert.equal(storeSuffix(request(), { DEPLOY_ID: "build" }), "");
  assert.equal(storeSuffix(undefined, { CONTEXT: "production" }), "");
  assert.equal(storeSuffix(undefined, {}), "");
  assert.equal(storeSuffix(undefined, { CONTEXT: "deploy-preview", DEPLOY_ID: "build" }), "-build");
});
