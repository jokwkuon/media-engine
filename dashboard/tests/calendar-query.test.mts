import assert from "node:assert/strict";
import test from "node:test";
import { calendarPosts } from "../src/lib/calendar-query.ts";

test("a bounded brand calendar filters through the account before applying its limit", () => {
  const path = calendarPosts("brand-one", "id,title", "limit=5&order=id");
  const params = new URL(path,"http://localhost").searchParams;
  assert.equal(params.get("select"), "id,title,social_accounts!inner(brand_id)");
  assert.equal(params.get("social_accounts.brand_id"), "eq.brand-one");
  assert.equal(params.get("limit"), "5");
  assert.equal(params.get("order"), "id");
  assert.equal(new URL(calendarPosts("all","id","limit=5"),"http://localhost").searchParams.get("select"),"id");
});
