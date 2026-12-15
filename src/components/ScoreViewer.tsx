import { useEffect, useMemo, useState } from 'react';
import { Check, Code2, Copy, Download, FileMusic } from 'lucide-react';
import type { TranscriptionPageResult } from '../types/omr';

interface ScoreViewerProps {
  results: TranscriptionPageResult[];
  modelId?: string;
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function ScoreViewer({ results, modelId }: ScoreViewerProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSelectedIndex(0);
  }, [results]);

  const currentItem = useMemo(() => {
    if (!results.length) return null;
    return results[Math.min(selectedIndex, results.length - 1)];
  }, [results, selectedIndex]);

  if (!results.length || !currentItem) {
    return (
      <div className="card">
        <div className="empty-state">
          <div className="empty-state-icon">
            <Code2 size={22} />
          </div>
          <p>El resultado aparecerá aquí.</p>
        </div>
      </div>
    );
  }

  const ext = currentItem.encoding.toLowerCase() === 'kern' ? 'krn' : 'musicxml';
  const mime =
    ext === 'krn' ? 'text/plain;charset=utf-8' : 'application/vnd.recordare.musicxml+xml;charset=utf-8';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentItem.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback silencioso si el navegador bloquea clipboard
    }
  };

  const handleDownloadCurrent = () => {
    const baseName = currentItem.image
      ? currentItem.image.replace(/\.[^.]+$/, '')
      : `pagina-${currentItem.page + 1}`;
    downloadTextFile(`${baseName}.${ext}`, currentItem.content, mime);
  };

  return (
    <div className="card">
      <div className="card-header">
        <h2>
          <FileMusic size={17} />
          Resultado
          <span className="badge badge-neutral">{currentItem.encoding.toUpperCase()}</span>
          {modelId && <span className="badge badge-neutral">{modelId}</span>}
        </h2>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy}>
            {copied ? <Check size={14} color="var(--success)" /> : <Copy size={14} />}
            {copied ? 'Copiado' : 'Copiar'}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleDownloadCurrent}>
            <Download size={14} />
            Descargar .{ext}
          </button>
        </div>
      </div>

      {results.length > 1 && (
        <div className="viewer-toolbar">
          <div className="viewer-tabs">
            {results.map((item, idx) => (
              <button
                key={`${item.page}-${idx}`}
                type="button"
                className={`btn btn-sm ${idx === selectedIndex ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setSelectedIndex(idx)}
              >
                Pág. {idx + 1}
              </button>
            ))}
          </div>
        </div>
      )}

      <pre className="code-viewer">{currentItem.content}</pre>
    </div>
  );
}
