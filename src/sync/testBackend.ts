/** Used only by the automated browser tests (build with VITE_FAKE_BACKEND=1). */
import type { Backend } from './backend';
import { FakeBackend, FakeServer } from './fakeBackend';

declare global {
  interface Window {
    __awaazFake?: { server: FakeServer; backend: FakeBackend; FakeBackend: typeof FakeBackend };
  }
}

export function testBackend(): Backend {
  if (!window.__awaazFake) {
    const server = new FakeServer();
    window.__awaazFake = { server, backend: new FakeBackend(server), FakeBackend };
  }
  return window.__awaazFake.backend;
}
