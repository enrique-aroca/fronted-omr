import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Cpu, Info, Loader2, RefreshCw } from 'lucide-react';
import { ApiError, fetchAdminModels, updateAdminModelEnabled } from '../api/omrClient';
import type { AdminModelRecord } from '../types/omr';

interface AdminModelsTabProps {
  adminToken?: string;
  onUnauthorized: () => void;
  onModelsChanged?: () => void;
}

function formatEncodingLabel(enc: string): string {
  const lower = enc.toLowerCase();
  if (lower === 'musicxml') return 'MusicXML';
  if (lower === 'kern') return '**kern';
  return enc;
}

export function AdminModelsTab({
  adminToken,
  onUnauthorized,
  onModelsChanged,
}: AdminModelsTabProps) {
  const [models, setModels] = useState<AdminModelRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleApiError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : fallback);
    },
    [onUnauthorized],
  );

  const loadModels = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminModels(adminToken);
      setModels(res.models || []);
    } catch (err) {
      handleApiError(err, 'No se pudo cargar la lista de modelos.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, handleApiError]);

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  const handleToggle = async (model: AdminModelRecord) => {
    setError(null);
    setFeedback(null);
    setUpdatingId(model.id);
    try {
      const updated = await updateAdminModelEnabled(model.id, !model.enabled, adminToken);
      setModels((prev) => prev.map((m) => (m.id === model.id ? updated : m)));
      setFeedback(
        updated.enabled
          ? `Modelo "${model.id}" habilitado.`
          : `Modelo "${model.id}" deshabilitado.`,
      );
      onModelsChanged?.();
    } catch (err) {
      handleApiError(err, `No se pudo actualizar el estado de "${model.id}".`);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <h2>
          <Cpu size={17} />
          Modelos
          <span className="badge badge-neutral">{models.length}</span>
        </h2>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={loadModels}
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          Actualizar
        </button>
      </div>

      <div className="card-body">
        <div className="alert alert-info" style={{ marginTop: 0, marginBottom: 16 }}>
          <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            Deshabilitar un modelo bloquea nuevas transcripciones al instante y evita precargarlo en
            nuevos workers.
          </span>
        </div>

        {feedback && (
          <div className="alert alert-success" style={{ marginTop: 0, marginBottom: 16 }}>
            <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div className="alert alert-danger" style={{ marginTop: 0, marginBottom: 16 }}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        {loading && models.length === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 36, gap: 10, color: 'var(--text-subtle)' }}>
            <Loader2 size={18} className="spin" />
            <span>Cargando modelos...</span>
          </div>
        ) : models.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-subtle)' }}>
            No hay modelos configurados.
          </div>
        ) : (
          <div className="model-list">
            {models.map((m) => {
              const formats = Array.from(
                new Set((m.returns?.map((r) => r.encoding) || [m.encoding]).filter(Boolean)),
              );
              const isBusy = updatingId === m.id;

              return (
                <div key={m.id} className={`model-row ${!m.enabled ? 'is-disabled' : ''}`}>
                  <div className="model-row-info">
                    <div className="model-row-title">
                      <span className="mono" style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                        {m.id}
                      </span>
                      <span className="badge badge-neutral">v{m.version}</span>
                      {m.backend && <span className="badge badge-neutral">{m.backend}</span>}
                      {m.is_default && <span className="badge badge-accent">Por defecto</span>}
                    </div>
                    <div className="model-row-meta">
                      <span>Formatos: {formats.map(formatEncodingLabel).join(', ')}</span>
                      {m.scope && <span>· Ámbito: {m.scope}</span>}
                    </div>
                  </div>

                  <div className="model-row-action">
                    {isBusy && <Loader2 size={15} className="spin" color="var(--text-subtle)" />}
                    <label className="switch-wrap">
                      <input
                        type="checkbox"
                        className="switch-input"
                        checked={m.enabled}
                        disabled={isBusy}
                        onChange={() => handleToggle(m)}
                      />
                      <span className="switch-track" aria-hidden="true">
                        <span className="switch-thumb" />
                      </span>
                      <span className={`badge ${m.enabled ? 'badge-success' : 'badge-neutral'}`}>
                        {m.enabled ? 'Habilitado' : 'Deshabilitado'}
                      </span>
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
