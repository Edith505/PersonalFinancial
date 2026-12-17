export const noticeEvent = "fintrack:success";

export function notify(message: string) {
  window.dispatchEvent(new CustomEvent(noticeEvent, { detail: message }));
}
