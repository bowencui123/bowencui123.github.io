import { site } from "../siteConfig";
import { isValidAvailability } from "./coffeeChatSlots";

// Web app URL of apps-script/coffee-chat (see its README). Empty hides the feature.
export const COFFEE_CHAT_ENDPOINT = site.coffeeChatEndpoint || "";

const MAX_AGE_MS = 60 * 1000;
let cached = null;

// Availability shared by the sidebar hint and the dialog; reused for a minute.
export function fetchAvailability({ fresh = false } = {}) {
  if (!COFFEE_CHAT_ENDPOINT) return Promise.reject(new Error("Coffee chat is not configured"));
  if (!fresh && cached && Date.now() - cached.at < MAX_AGE_MS) return cached.promise;
  const promise = fetch(COFFEE_CHAT_ENDPOINT, { cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then((data) => {
      if (!isValidAvailability(data)) throw new Error(data?.error || "Unexpected response");
      return data;
    });
  cached = { at: Date.now(), promise };
  promise.catch(() => {
    if (cached?.promise === promise) cached = null;
  });
  return promise;
}

// Sent as text/plain so the browser makes a simple request (no CORS preflight,
// which Apps Script web apps cannot answer).
export async function requestCoffeeChat(body) {
  const response = await fetch(COFFEE_CHAT_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
