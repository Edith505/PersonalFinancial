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
  else if (response.ok) window.dispatchEvent(new Event(activity));
  return response;
}
