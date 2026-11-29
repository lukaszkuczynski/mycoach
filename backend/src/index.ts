import { createApp } from './app.js';
import { createGarminClient } from './garmin/index.js';

const port = Number(process.env.PORT ?? 3000);
const app = createApp({ steps: createGarminClient() });

app.listen(port, () => {
  console.log(`backend listening on http://localhost:${port}`);
});
