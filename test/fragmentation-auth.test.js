import test from "node:test";
import assert from "node:assert/strict";
import { requireFragmentationAdmin } from "../functions/_lib/fragmentation-auth.js";

test("rejects requests without a bearer token", async () => {
  let called = false;
  const result = await requireFragmentationAdmin(new Request("https://example.test/api"), async () => {
    called = true;
    throw new Error("fetch should not run");
  });
  assert.equal(result.ok, false);
  assert.equal(result.response.status, 401);
  assert.equal(called, false);
});

test("accepts only an active administrator profile", async () => {
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, options });
    if (String(url).includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "user-123" }), { status: 200 });
    }
    return new Response(JSON.stringify([{ role: "admin", active: true }]), { status: 200 });
  };
  const request = new Request("https://example.test/api", {
    headers: { authorization: "Bearer valid-session-token" }
  });
  const result = await requireFragmentationAdmin(request, fakeFetch);
  assert.equal(result.ok, true);
  assert.equal(result.userId, "user-123");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].options.headers.authorization, "Bearer valid-session-token");
});

test("rejects inactive or non-admin profiles", async () => {
  const fakeFetch = async url => String(url).includes("/auth/v1/user")
    ? new Response(JSON.stringify({ id: "user-456" }), { status: 200 })
    : new Response(JSON.stringify([{ role: "client", active: true }]), { status: 200 });
  const request = new Request("https://example.test/api", {
    headers: { authorization: "Bearer valid-session-token" }
  });
  const result = await requireFragmentationAdmin(request, fakeFetch);
  assert.equal(result.ok, false);
  assert.equal(result.response.status, 403);
});
