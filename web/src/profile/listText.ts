export function csv(values: string[] | undefined): string {
  return (values || []).join(', ')
}

export function parseCsv(text: string): string[] {
  return text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}
