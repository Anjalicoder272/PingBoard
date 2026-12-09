// Blocks monitors that point at private networks (SSRF protection). An uptime checker fetches URLs that
// users type in, so without this anyone could make the server request http://169.254.169.254/ (cloud
// metadata) or services on its internal network. The check runs at connect time (see safeLookup), which
// also defeats DNS rebinding: the IP we validate is the IP we connect to.
import dns from "node:dns";
import net from "node:net";
import { config } from "../config.js";

const V4_BLOCKED = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];

function v4ToInt(ip) {
  return ip.split(".").reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

function isBlockedV4(ip) {
  const n = v4ToInt(ip);
  return V4_BLOCKED.some(([base, bits]) => {
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (n & mask) === (v4ToInt(base) & mask);
  });
}

export function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) return isBlockedV4(ip);
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isBlockedV4(mapped[1]);
    return (
      lower === "::" || lower === "::1" ||
      /^f[cd]/.test(lower) ||          // fc00::/7 unique local
      /^fe[89ab]/.test(lower) ||       // fe80::/10 link local
      /^ff/.test(lower) ||             // multicast
      lower.startsWith("64:ff9b:") ||  // NAT64
      lower.startsWith("2001:db8")     // documentation
    );
  }
  return true;
}

export class TargetError extends Error {}

/** Syntax rules for a monitor URL. Returns the normalised URL string. */
export function parseTargetUrl(raw) {
  let url;
  try {
    url = new URL(String(raw).trim());
  } catch {
    throw new TargetError("Enter a full URL, like https://example.com");
  }
  if (!["http:", "https:"].includes(url.protocol)) throw new TargetError("Only http:// and https:// URLs can be monitored.");
  if (url.username || url.password) throw new TargetError("Remove the username and password from the URL.");
  if (!url.hostname || (!url.hostname.includes(".") && !net.isIP(url.hostname) && !config.allowPrivateTargets)) {
    throw new TargetError("Enter a public domain name, like example.com.");
  }
  return url.toString();
}

/** dns.lookup replacement for http(s).request: refuses to connect to private addresses. */
export function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err);
    const list = Array.isArray(addresses) ? addresses : [{ address: addresses, family: options.family || 4 }];
    if (!config.allowPrivateTargets && list.some((a) => isPrivateAddress(a.address))) {
      const blocked = new TargetError("This address points to a private network and can't be monitored.");
      blocked.code = "EPRIVATE";
      return callback(blocked);
    }
    if (options.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}

/** Full check used when a monitor is created or edited: syntax plus a DNS lookup. */
export async function validateTarget(raw) {
  const normalised = parseTargetUrl(raw);
  const { hostname } = new URL(normalised);
  const host = hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) {
    if (!config.allowPrivateTargets && isPrivateAddress(host)) {
      throw new TargetError("This address points to a private network and can't be monitored.");
    }
    return normalised;
  }
  await new Promise((resolve, reject) => {
    safeLookup(host, {}, (err) => {
      if (!err) return resolve();
      if (err instanceof TargetError) return reject(err);
      return reject(new TargetError(`We couldn't find ${host}. Check the domain name.`));
    });
  });
  return normalised;
}
