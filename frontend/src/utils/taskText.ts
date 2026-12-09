// Cultivation tasks are stored in English; the ML service adds `title_si`,
// `description_ta`, … to every task it returns. Picks the one for `lang`,
// falling back to the English field.
export function taskText(
  task: Record<string, unknown> | null | undefined,
  key: string,
  lang?: string | null,
): string {
  if (!task) return '';
  return String((lang && lang !== 'en' && task[`${key}_${lang}`]) || task[key] || '');
}
