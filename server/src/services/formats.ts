export const imageInputs = ['png', 'jpg', 'jpeg', 'webp', 'tiff', 'avif', 'gif', 'bmp', 'svg', 'ico', 'heic', 'heif'];
export const imageOutputs = ['png', 'jpg', 'jpeg', 'webp', 'tiff', 'avif', 'gif', 'bmp', 'svg', 'ico'];
export const documentGroups = [
  ['doc', 'docx', 'odt', 'rtf', 'txt', 'html', 'htm', 'md'],
  ['xls', 'xlsx', 'ods', 'csv'],
  ['ppt', 'pptx', 'odp'],
];
export const videoInputs = ['mp4', 'avi', 'mkv', 'webm', 'mov', 'flv', 'wmv', 'ts', 'm4v', '3gp'];
export const videoOutputs = ['mp4', 'avi', 'mkv', 'webm', 'mov', 'flv', 'wmv', 'gif'];
export const audioInputs = ['mp3', 'wav', 'aac', 'ogg', 'flac', 'wma', 'm4a', 'opus'];
export const audioOutputs = ['mp3', 'wav', 'aac', 'ogg', 'flac'];
export const ebookInputs = ['epub', 'mobi', 'azw3', 'fb2', 'lit', 'pdb', 'cbz', 'cbr'];
export const ebookOutputs = ['epub', 'mobi', 'azw3', 'fb2'];

export function conversionTargets(): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const group of documentGroups) {
    for (const input of group) map[input] = ['pdf', ...group.filter(f => f !== input && !['md', 'htm'].includes(f))];
  }
  map.md = ['pdf'];
  for (const input of imageInputs) map[input] = [...imageOutputs, 'pdf'];
  for (const input of videoInputs) map[input] = [...videoOutputs, ...audioOutputs];
  for (const input of audioInputs) map[input] = [...audioOutputs];
  for (const input of ebookInputs) map[input] = ['pdf', ...ebookOutputs.filter(f => f !== input)];
  // PDF imports into Writer; spreadsheet and presentation reconstruction is unsupported.
  map.pdf = ['docx', 'odt', 'rtf', 'txt', 'html', ...imageOutputs, ...ebookOutputs];
  return map;
}
