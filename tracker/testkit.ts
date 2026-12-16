// Small helpers shared by the tracker tests.

// Waits until `ready()` is true; fails the test after `ms` instead of hanging forever.
export async function waitFor(ready: () => boolean, ms = 1500): Promise<void> {
  const until = Date.now() + ms

  while (!ready()) {
    if (Date.now() > until) {
      throw new Error(`waitFor: condition not met within ${ms} ms`)
    }

    await new Promise(resolve => setTimeout(resolve, 5))
  }
}
