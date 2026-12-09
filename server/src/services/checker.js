// Performs one HTTP check. Uses node:http(s) directly (not fetch) so the connection goes through
// safeLookup, and so redirects are NOT followed: a 3xx counts as "up" and can't bounce us to an internal URL.
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { config } from "../config.js";
import { isPrivateAddress, safeLookup } from "./targetGuard.js";

const MAX_BODY_BYTES = 1024 * 1024;
const USER_AGENT = "PingboardBot/1.0 (+uptime monitor)";

function describeError(err) {
  if (err.code === "EPRIVATE") return err.message;
  const messages = {
    ENOTFOUND: "Domain not found (DNS lookup failed)",
    EAI_AGAIN: "DNS lookup timed out",
    ECONNREFUSED: "Connection refused",
    ECONNRESET: "Connection was reset",
    ETIMEDOUT: "Timed out",
    EHOSTUNREACH: "Host unreachable",
    CERT_HAS_EXPIRED: "SSL certificate has expired",
    DEPTH_ZERO_SELF_SIGNED_CERT: "Self-signed SSL certificate",
    ERR_TLS_CERT_ALTNAME_INVALID: "SSL certificate does not match the domain",
    UNABLE_TO_VERIFY_LEAF_SIGNATURE: "SSL certificate could not be verified",
  };
  return messages[err.code] || err.message || "Request failed";
}

function isExpected(statusCode, expectedStatus) {
  if (expectedStatus) return statusCode === expectedStatus;
  return statusCode >= 200 && statusCode < 400;
}

/**
 * @returns {Promise<{ok: boolean, statusCode: number|null, responseMs: number|null, error: string}>}
 */
export function performCheck(monitor) {
  const { url, method = "GET", timeoutMs = 10000, expectedStatus = null, keyword = "" } = monitor;
  const target = new URL(url);
  const client = target.protocol === "https:" ? https : http;
  const started = process.hrtime.bigint();
  const elapsed = () => Math.round(Number(process.hrtime.bigint() - started) / 1e6);

  // Node skips the lookup hook for IP-literal hosts, so check those here.
  const host = target.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && !config.allowPrivateTargets && isPrivateAddress(host)) {
    return Promise.resolve({ ok: false, statusCode: null, responseMs: null, error: "This address points to a private network and can't be monitored." });
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const req = client.request(
      target,
      {
        method: keyword ? "GET" : method,
        lookup: safeLookup,
        headers: { "User-Agent": USER_AGENT, Accept: "*/*" },
      },
      (res) => {
        const statusCode = res.statusCode;
        const responseMs = elapsed();
        const statusOk = isExpected(statusCode, expectedStatus);
        if (!keyword || !statusOk) {
          res.resume();
          return finish({
            ok: statusOk,
            statusCode,
            responseMs,
            error: statusOk ? "" : `Unexpected status ${statusCode}${expectedStatus ? ` (expected ${expectedStatus})` : ""}`,
          });
        }
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          body += chunk;
          if (body.length > MAX_BODY_BYTES) {
            res.destroy();
            const found = body.includes(keyword);
            finish({ ok: found, statusCode, responseMs, error: found ? "" : `Keyword "${keyword}" not found` });
          }
        });
        res.on("end", () => {
          const found = body.includes(keyword);
          finish({ ok: found, statusCode, responseMs, error: found ? "" : `Keyword "${keyword}" not found` });
        });
        res.on("error", (err) => finish({ ok: false, statusCode, responseMs, error: describeError(err) }));
      },
    );

    const timer = setTimeout(() => {
      req.destroy(Object.assign(new Error("Timed out"), { code: "ETIMEDOUT" }));
      finish({ ok: false, statusCode: null, responseMs: null, error: `Timed out after ${Math.round(timeoutMs / 1000)}s` });
    }, timeoutMs);

    req.on("error", (err) => finish({ ok: false, statusCode: null, responseMs: null, error: describeError(err) }));
    req.end();
  });
}
