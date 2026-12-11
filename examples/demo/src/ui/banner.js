// The "you are being throttled" banner shown by the web page.
import { hit } from '../store.js';

export function bannerText(client) {
  const used = hit(client, Date.now()).count;
  return used > 50 ? `Careful: ${used} requests used this minute.` : '';
}
