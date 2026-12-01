import { useState } from 'react';
import { downloadBlob, updateMetadata } from '@/services/api';

type Fields = { title: string; author: string; subject: string; creator: string };
export default function PdfMetadataEditor({ file, metadata }: { file: File; metadata: { [K in keyof Fields]: string | null } }) {
  const [fields, setFields] = useState<Fields>({ title: metadata.title || '', author: metadata.author || '', subject: metadata.subject || '', creator: metadata.creator || '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Blob | null>(null);
  async function apply() {
    setBusy(true); setError(''); setResult(null);
    try { setResult(await updateMetadata(file, fields)); }
    catch (err: any) { setError(err.message || 'Could not update metadata'); }
    finally { setBusy(false); }
  }
  return <div className="space-y-3 mt-6">
    <h4 className="text-sm font-semibold text-ink">Edit PDF metadata</h4>
    {(Object.keys(fields) as (keyof Fields)[]).map(key => <label key={key} className="block text-xs text-ink-muted capitalize">{key}
      <input className="input-field mt-1" value={fields[key]} disabled={busy} onChange={event => { setFields(prev => ({ ...prev, [key]: event.target.value })); setResult(null); }} />
    </label>)}
    <button className="btn-primary" onClick={apply} disabled={busy}>{busy ? 'Applying…' : 'Apply metadata'}</button>
    {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
    {result && <button className="btn-primary" onClick={() => downloadBlob(result, `${file.name.replace(/\.pdf$/i, '')}-metadata.pdf`)}>Download updated PDF</button>}
  </div>;
}
