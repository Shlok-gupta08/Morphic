export class ValidationError extends Error {
  readonly status = 400;
}

export function numberOption(value: unknown, fallback: number, min: number, max: number, name: string, integer = false): number {
  const n = value === undefined || value === '' ? fallback : Number(value);
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    throw new ValidationError(`${name} must be ${integer ? 'an integer' : 'a number'} between ${min} and ${max}`);
  }
  return n;
}

/** Accept JSON arrays or page expressions, preserving the requested order. */
export function parsePages(value: unknown, total = 100000): number[] {
  let input = value;
  if (typeof input === 'string' && input.trim().startsWith('[')) {
    try { input = JSON.parse(input); } catch { throw new ValidationError('Invalid pages array'); }
  }
  if (Array.isArray(input)) {
    if (!input.length || input.some(p => !Number.isInteger(p) || p < 1 || p > total)) {
      throw new ValidationError(`Pages must be integers between 1 and ${total}`);
    }
    return [...new Set(input as number[])];
  }
  if (typeof input !== 'string' || !input.trim()) throw new ValidationError('Select at least one page');
  const pages: number[] = [];
  for (const part of input.split(',')) {
    const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) throw new ValidationError(`Invalid page selection: ${part}`);
    const start = Number(match[1]);
    const end = Number(match[2] ?? start);
    if (start < 1 || end > total || start > end) throw new ValidationError(`Page range must be between 1 and ${total}, in ascending order`);
    for (let page = start; page <= end; page++) pages.push(page);
  }
  return [...new Set(pages)];
}
