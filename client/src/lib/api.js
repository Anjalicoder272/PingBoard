export class ApiError extends Error {
  constructor(status, body) {
    const fallback =
      status === 0 ? "You seem to be offline. Check your connection and try again."
      : status === 429 ? "Too many attempts. Please wait a moment and try again."
      : status >= 500 ? "Something went wrong on our side. Please try again."
      : "Request failed. Please try again.";
    super(body?.error || fallback);
    this.status = status;
    this.fields = body?.fields || {};
  }
}

export async function api(path, { method = "GET", body, signal } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      signal,
      credentials: "same-origin",
      headers: { "X-Requested-With": "Pingboard", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw new ApiError(0);
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // Session expired or the account no longer exists: let the auth layer send the user to log in.
    if (res.status === 401) window.dispatchEvent(new Event("pb:unauthorized"));
    throw new ApiError(res.status, data);
  }
  return data;
}
