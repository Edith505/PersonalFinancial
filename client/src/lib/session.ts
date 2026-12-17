export const financialChange = "fintrack:financial-change";
export const activity = "fintrack:activity";
export const locked = "fintrack:locked";

export function lockTabs() {
  window.dispatchEvent(new Event(locked));
  const channel = new BroadcastChannel(locked);
  channel.postMessage("lock");
  channel.close();
}

export async function privateFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
) {
  const response = await fetch(input, init);
  if (response.status === 401) lockTabs();
  else if (response.ok) {
    window.dispatchEvent(new Event(activity));
    const method =
      init?.method ?? (input instanceof Request ? input.method : "GET");
    if (!["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase())) {
      window.dispatchEvent(new Event(financialChange));
      try {
        const channel = new BroadcastChannel(financialChange);
        channel.postMessage("refresh");
        channel.close();
      } catch {
        // Une notification inter-onglets ne doit pas faire échouer une écriture confirmée.
      }
    }
  }
  return response;
}
