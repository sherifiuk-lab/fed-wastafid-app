// Imported first in main.tsx: ES modules run in import order, and the app's hash router reads
// the address bar while its module loads, so the `#fw-handoff=…` fragment must be consumed
// before that (members coming from the old address keep their session).
import { importHandoff } from './lib/handoff';

try {
  importHandoff();
} catch {
  // Never let the session carry-over stop the app from starting.
}
