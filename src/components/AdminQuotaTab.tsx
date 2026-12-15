import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Gauge,
  Info,
  Loader2,
  RefreshCw,
  Save,
} from 'lucide-react';
import { ApiError, fetchAdminLiteQuota, updateAdminLiteQuota } from '../api/omrClient';
import type { LiteQuotaConfig } from '../types/omr';

interface AdminQuotaTabProps {
  adminToken?: string;
  onUnauthorized: () => void;
}

function formatWindow(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  if (seconds % 86400 === 0) {
    const days = seconds / 86400;
    return days === 1 ? '24 horas' : `${days} días`;
  }
  if (seconds % 3600 === 0) {
    const hours = seconds / 3600;
    return hours === 1 ? '1 hora' : `${hours} horas`;
  }
  if (seconds % 60 === 0) {
    const mins = seconds / 60;
    return mins === 1 ? '1 min' : `${mins} min`;
  }
  return `${seconds} s`;
}

function formatUpdatedAt(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-ES', {
    dateStyle: 'short',
    timeStyle: 'medium',
  });
}

export function AdminQuotaTab({ adminToken, onUnauthorized }: AdminQuotaTabProps) {
  const [config, setConfig] = useState<LiteQuotaConfig | null>(null);
  const [limitInput, setLimitInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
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

  const loadQuota = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminLiteQuota(adminToken);
      setConfig(data);
      setLimitInput(String(data.daily_limit));
    } catch (err) {
      handleApiError(err, 'No se pudo cargar la configuración de la cuota Lite.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, handleApiError]);

  useEffect(() => {
    loadQuota();
  }, [loadQuota]);

  const parsedLimit = Number(limitInput.trim());
  const isValidInput =
    limitInput.trim() !== '' && Number.isInteger(parsedLimit) && parsedLimit >= 1;
  const isUnchanged = config !== null && isValidInput && parsedLimit === config.daily_limit;

  const persistLimit = async (nextLimit: number, successMessage?: string) => {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await updateAdminLiteQuota(nextLimit, adminToken);
      setConfig(updated);
      setLimitInput(String(updated.daily_limit));
      setFeedback(
        successMessage ||
        `Cuota Lite actualizada a ${updated.daily_limit} páginas por ventana.`,
      );
    } catch (err) {
      handleApiError(err, 'No se pudo actualizar la cuota Lite.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidInput) {
      setError('Introduce un número entero mayor o igual que 1.');
      return;
    }
    await persistLimit(parsedLimit);
  };

  return (
    <div className="card">
      <div className="card-header">
        <h2>
          <Gauge size={17} />
          Cuota Lite
          {config && (
            <span className="badge badge-neutral">
              {config.daily_limit} págs. / {formatWindow(config.window_seconds)}
            </span>
          )}
        </h2>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={loadQuota}
          disabled={loading || saving}
        >
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          Actualizar
        </button>
      </div>

      <div className="card-body">
        <div className="alert alert-info" style={{ marginTop: 0, marginBottom: 16 }}>
          <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            Define el número máximo de páginas que pueden transcribir los usuarios públicos (modo
            Lite, sin token) en cada ventana de cuota.
          </span>
        </div>

        {config && !config.public_access_enabled && (
          <div className="alert alert-warning" style={{ marginTop: 0, marginBottom: 16 }}>
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              El acceso público Lite está deshabilitado actualmente en el servidor (
              <code>PUBLIC_ACCESS_ENABLED=false</code>). Esta cuota volverá a aplicarse cuando se
              habilite el acceso público.
            </span>
          </div>
        )}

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

        {loading && !config ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 36,
              gap: 10,
              color: 'var(--text-subtle)',
            }}
          >
            <Loader2 size={18} className="spin" />
            <span>Cargando configuración de cuota...</span>
          </div>
        ) : config ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="quota-stat-grid">
              <div className="quota-stat-card">
                <span className="quota-stat-label">Límite actual</span>
                <div className="quota-stat-value">
                  <span>{config.daily_limit} págs.</span>
                </div>
              </div>

              <div className="quota-stat-card">
                <span className="quota-stat-label">Ventana de renovación</span>
                <div className="quota-stat-value">
                  <span>{formatWindow(config.window_seconds)}</span>
                </div>
              </div>

              <div className="quota-stat-card">
                <span className="quota-stat-label">Acceso público Lite</span>
                <div className="quota-stat-value">
                  <span
                    className={`badge ${
                      config.public_access_enabled ? 'badge-success' : 'badge-warning'
                    }`}
                  >
                    {config.public_access_enabled ? 'Habilitado' : 'Deshabilitado'}
                  </span>
                </div>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="quota-form-box">
              <div className="quota-form-row">
                <div className="field" style={{ flex: '0 1 240px', marginBottom: 0 }}>
                  <label htmlFor="lite-daily-limit-input">
                    Nuevo límite de páginas (usuarios Lite)
                  </label>
                  <input
                    id="lite-daily-limit-input"
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    className="input mono"
                    value={limitInput}
                    onChange={(e) => {
                      setLimitInput(e.target.value);
                      if (error) setError(null);
                      if (feedback) setFeedback(null);
                    }}
                    disabled={saving}
                    required
                  />
                </div>

                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={saving || !isValidInput || isUnchanged}
                >
                  {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
                  Guardar cuota
                </button>
              </div>

              <div className="model-row-meta" style={{ marginTop: 10 }}>
                <span>Última modificación: {formatUpdatedAt(config.updated_at)}</span>
              </div>
            </form>
          </div>
        ) : null}
      </div>
    </div>
  );
}
