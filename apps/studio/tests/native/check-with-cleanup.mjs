// A lost device can break several cleanup steps after the original assertion.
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
    throw new AggregateError(failures, 'Native check and cleanup errors', { cause: failures[0] });
  }
}
