import { test } from "node:test";
import assert from "node:assert/strict";
import "./helpers.js";
import { isPrivateAddress, parseTargetUrl, validateTarget, TargetError } from "../src/services/targetGuard.js";

test("private, loopback, link-local and metadata addresses are blocked", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "0.0.0.0",
    "100.64.0.1", "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"]) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111"]) {
    assert.equal(isPrivateAddress(ip), false, ip);
  }
});

test("only plain http(s) URLs to real hostnames are accepted", () => {
  assert.equal(parseTargetUrl(" https://example.com "), "https://example.com/");
  for (const bad of ["ftp://example.com", "file:///etc/passwd", "javascript:alert(1)", "https://user:pw@example.com", "example.com", "http://intranet/"]) {
    assert.throws(() => parseTargetUrl(bad), TargetError, bad);
  }
});

test("validateTarget rejects IP literals and hostnames that resolve to private addresses", async () => {
  await assert.rejects(validateTarget("http://169.254.169.254/latest/meta-data"), TargetError);
  await assert.rejects(validateTarget("http://[::1]:8080/"), TargetError);
  await assert.rejects(validateTarget("http://localhost.:3000/"), TargetError);
});
