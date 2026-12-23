// Opens a web link in the default browser. Links come from third-party feeds, so
// they are never passed through a shell and only http(s) is allowed.
import { spawn } from 'child_process';

const OPENERS = { darwin: ['open'], win32: ['rundll32', 'url.dll,FileProtocolHandler'] };

export function openUrl(url, onError = () => {}) {
  let href;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('not a web link');
    href = parsed.href;
  } catch {
    onError('Refused to open a link that is not a web address');
    return;
  }
  const [command, ...args] = OPENERS[process.platform] || ['xdg-open'];
  const child = spawn(command, [...args, href], { stdio: 'ignore', detached: true });
  child.on('error', () => onError(`No browser opener found. Link: ${href}`));
  child.unref();
}
