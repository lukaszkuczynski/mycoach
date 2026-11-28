/**
 * Manual check against real Garmin:
 *   npm run garmin:steps -w backend -- 2026-11-21 2026-11-27
 * Prints the steps contract JSON. Reads backend/.env.
 */
import { createGarminClient, GarminError } from '../garmin/index.js';

const [from, to] = process.argv.slice(2);
if (!from || !to) {
  console.error('Usage: npm run garmin:steps -w backend -- <from YYYY-MM-DD> <to YYYY-MM-DD>');
  process.exit(2);
}

try {
  const steps = await createGarminClient().getDailySteps(from, to);
  console.log(JSON.stringify(steps, null, 2));
} catch (err) {
  const known = err instanceof GarminError || err instanceof RangeError;
  console.error(known ? `${err.name}: ${err.message}` : err);
  process.exit(1);
}
