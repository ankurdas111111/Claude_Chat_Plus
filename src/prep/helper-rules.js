// Which tab may receive a code-helper question, and when a chat address may be recorded as a lesson's
// helper chat (src/background/helper.js). Pure, so the rules that keep the lesson chat clean are tested.
//
// link: { helperConv?, tabId?, awaitingTab? } — awaitingTab is the tab a first question was just handed
// to, while the new chat has no address yet.
import { routeKey } from '../tools/route.js';

/**
 * May a question be typed into a tab showing `route`? Once the helper chat has an address, only that chat;
 * before that, only a fresh /new page. Never the lesson chat itself.
 */
export function acceptsDelivery(route, link = {}, lesson = null) {
  if (link.helperConv) {
    const key = routeKey(route);
    return key !== null && key === link.helperConv && key !== lesson;
  }
  return route?.kind === 'new';
}

/**
 * May `msg.conv` become this lesson's helper chat? Only when the report (helper:conv, sent only after a first
 * question was delivered) comes from the tab that was just handed that question, the lesson has no helper chat
 * yet, and the address is not the lesson chat or any other lesson's (or helper's) chat. `taken`: every lesson
 * key and helperConv in storage; it holds this lesson's own key, since its link is stored under it.
 */
/** @param {{ conv?: string }} msg @param {{ helperConv?: string, awaitingTab?: number } | null} link @param {{ tabId?: number, taken?: string[] }} [opts] */
export function mayAdopt(msg, link, { tabId, taken = [] } = {}) {
  if (!msg?.conv || !link || link.helperConv) return false;
  if (tabId == null || link.awaitingTab == null || link.awaitingTab !== tabId) return false;
  return !taken.includes(msg.conv);
}
