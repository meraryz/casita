// Cloudflare runs this for every request to the site. All the server code is in server/casita.js.
import { handle } from '../server/casita.js';

export const onRequest = handle;
