// Preserve the assertion failure even when the browser or device disconnects during cleanup.
export async function checkWithCleanup(check, ...cleanups) {
  const failures = [];
  try {
    await check();
  } catch (error) {
    failures.push(error);
  }
  for (const cleanup of cleanups) {
    try {
      await cleanup();
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length === 1) throw failures[0];
  if (failures.length > 1) {
    throw new AggregateError(failures, 'Check and cleanup errors', { cause: failures[0] });
  }
}
