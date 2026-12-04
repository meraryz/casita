// The Cloudflare Worker: every request comes here first (see wrangler.jsonc).
// server/casita.js handles the API and the listing pages; everything else is a file from public/.
import { handle } from './casita.js';

export default {
  fetch(request, env) {
    return handle({ request, env, next: () => env.ASSETS.fetch(request) });
  },
};
