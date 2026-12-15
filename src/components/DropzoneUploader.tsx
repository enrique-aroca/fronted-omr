import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Trash2, UploadCloud } from 'lucide-react';
import type { QueuedImageFile } from '../types/omr';

interface DropzoneUploaderProps {
  files: QueuedImageFile[];
  disabled?: boolean;
  onAddFiles: (newFiles: File[]) => void;
  onRemoveFile: (id: string) => void;
  onMoveFile: (index: number, direction: -1 | 1) => void;
  onClearAll: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DropzoneUploader({
  files,
  disabled,
  onAddFiles,
  onRemoveFile,
  onMoveFile,
  onClearAll,
}: DropzoneUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || disabled) return;
    const images = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (images.length > 0) {
      onAddFiles(images);
    }
  };

  return (
    <div className="field">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <label style={{ margin: 0 }}>Imágenes ({files.length})</label>
        {files.length > 0 && !disabled && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClearAll}>
            Limpiar
          </button>
        )}
      </div>

      <div
        className={`dropzone ${dragging ? 'dragging' : ''}`}
        onClick={() => !disabled && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          disabled={disabled}
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <UploadCloud size={24} color="var(--text-muted)" />
        <p className="dropzone-title">Arrastra imágenes o haz clic para subir</p>
        <p className="dropzone-sub">PNG, JPG o WebP</p>
      </div>

      {files.length > 0 && (
        <div className="file-list">
          {files.map((item, idx) => (
            <div key={item.id} className="file-item">
              <img src={item.previewUrl} alt={item.file.name} className="file-thumb" />
              <div className="file-meta">
                <div className="file-name" title={item.file.name}>
                  <span style={{ color: 'var(--accent)', fontWeight: 700, marginRight: 6 }}>#{idx + 1}</span>
                  {item.file.name}
                </div>
                <div className="file-sub">{formatBytes(item.file.size)}</div>
              </div>
              <div className="file-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={disabled || idx === 0}
                  onClick={() => onMoveFile(idx, -1)}
                  title="Subir página"
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={disabled || idx === files.length - 1}
                  onClick={() => onMoveFile(idx, 1)}
                  title="Bajar página"
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={disabled}
                  onClick={() => onRemoveFile(item.id)}
                  title="Eliminar"
                  style={{ color: 'var(--danger)' }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}

          {!disabled && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => inputRef.current?.click()}
              style={{ alignSelf: 'flex-start', marginTop: 4 }}
            >
              <ImagePlus size={14} />
              Añadir páginas
            </button>
          )}
        </div>
      )}
    </div>
  );
}
