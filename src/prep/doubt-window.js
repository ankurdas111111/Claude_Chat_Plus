// How a lesson and its doubts chat share the screen: each fills the screen in its own window and one click
// switches between them. Nothing is tiled, shrunk or minimised. Pure (test/unit/doubts.test.mjs).

/** The state a chat window opens in: full screen beside a full-screen window, otherwise maximised. */
export const openState = (otherState) => (otherState === 'fullscreen' ? 'fullscreen' : 'maximized');

/** The state to give a chat window being brought forward, or null to leave it (it already fills the screen). */
export const showState = (state, otherState) => (state === 'maximized' || state === 'fullscreen' ? null : openState(otherState));
