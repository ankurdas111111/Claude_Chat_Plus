// Native-messaging errors from Chrome and Firefox, mapped to the runner states the workspace and popup
// explain. Pure (takes the error text), so both browsers' wordings are unit-tested.
//
// Chrome: "Specified native messaging host not found.", "Access to the specified native messaging host
// is forbidden.", "Native host has exited.", "Error when communicating with the native messaging host."
// Firefox (MDN, Native messaging > Troubleshooting): "No such native application <name>", "File at path
// <path> does not exist, or is not executable", "This extension does not have permission to use native
// application <name> (or the application is not installed)", "Invalid application <name>".

/** @type {[string, RegExp][]} */
const RULES = [
  // Before the not-installed rule: Chrome's "forbidden" text also contains "specified native messaging host".
  ['forbidden', /Access to the specified native messaging host is forbidden|does not have permission to use native application/i],
  ['not-installed', /not found|Specified native messaging host|No such native application|File at path .* does not exist|Invalid application/i],
  ['crashed', /exited|Error when communicating/i],
];

/** 'not-installed' | 'forbidden' | 'crashed' | 'error' */
export function classifyRunnerError(message = '') {
  const text = String(message ?? '');
  return RULES.find(([, re]) => re.test(text))?.[0] ?? 'error';
}
