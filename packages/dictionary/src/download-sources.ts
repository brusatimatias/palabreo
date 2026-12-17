// `pnpm dictionary:download`: only fetches and verifies the pinned sources (§6.3 step 1).
// load-words runs it too, so this is for checking the inputs on their own.
import { downloadSources } from './download';

await downloadSources();
