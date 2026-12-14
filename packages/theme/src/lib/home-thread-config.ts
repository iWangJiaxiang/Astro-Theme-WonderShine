// Shared by the homepage and Studio, including sites without explicit settings.
export const homeThreadDefaults = {
  home_thread_count: 3,
  home_expanded_count: 8,
  home_first_lines: 6,
  home_other_lines: 3,
};

export function isHomeThreadLimit(value: unknown, minimum = 0): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum;
}
