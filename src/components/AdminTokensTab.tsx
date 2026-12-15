import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  ApiError,
  createAdminToken,
  deleteAdminToken,
  fetchAdminTokens,
  resetActorQuota,
  rotateAdminToken,
  updateAdminToken,
} from '../api/omrClient';
import type { UserTokenRecord } from '../types/omr';

interface AdminTokensTabProps {
  adminToken?: string;
  onUnauthorized: () => void;
}

interface RevealedTokenState {
  name: string;
  token: string;
  action: 'created' | 'rotated';
}

interface PendingConfirmAction {
  type: 'rotate' | 'delete';
  record: UserTokenRecord;
}

function formatDate(iso: string | null): string {
  if (!iso) return 'Nunca';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-ES', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function parseDailyLimit(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 1) {
    throw new Error('El límite diario debe ser un número entero mayor o igual a 1, o dejarse vacío para ilimitado.');
  }
  return num;
}

const DEFAULT_NEW_TOKEN_LIMIT = '40';

export function AdminTokensTab({ adminToken, onUnauthorized }: AdminTokensTabProps) {
  const [tokens, setTokens] = useState<UserTokenRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create form state
  const [newName, setNewName] = useState('');
  const [newLimit, setNewLimit] = useState(DEFAULT_NEW_TOKEN_LIMIT);
  const [creating, setCreating] = useState(false);

  // Inline daily_limit edits keyed by token id
  const [limitDrafts, setLimitDrafts] = useState<Record<number, string>>({});
  const [busyIds, setBusyIds] = useState<Record<number, string>>({});

  // Modals
  const [revealed, setRevealed] = useState<RevealedTokenState | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);

  // Ensure any one-time secret is cleared on unmount
  useEffect(() => {
    return () => {
      setRevealed(null);
    };
  }, []);

  const handleApiError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setRevealed(null);
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : fallback);
    },
    [onUnauthorized],
  );

  const loadTokens = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminTokens(adminToken);
      const list = res.tokens || [];
      setTokens(list);
      const drafts: Record<number, string> = {};
      for (const t of list) {
        drafts[t.id] = t.daily_limit === null ? '' : String(t.daily_limit);
      }
      setLimitDrafts(drafts);
    } catch (err) {
      handleApiError(err, 'No se pudieron cargar los tokens.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, handleApiError]);

  useEffect(() => {
    loadTokens();
  }, [loadTokens]);

  const setRowBusy = (id: number, op: string | null) => {
    setBusyIds((prev) => {
      if (!op) {
        const next = { ...prev };
        delete next[id];
        return next;
      }
      return { ...prev, [id]: op };
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) return;

    setError(null);
    setFeedback(null);

    let parsedLimit: number | null;
    try {
      parsedLimit = parseDailyLimit(newLimit);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Límite inválido.');
      return;
    }

    setCreating(true);
    try {
      const created = await createAdminToken(
        { name: cleanName, daily_limit: parsedLimit },
        adminToken,
      );
      setNewName('');
      setNewLimit(DEFAULT_NEW_TOKEN_LIMIT);
      setCopied(false);
      setRevealed({
        name: created.name,
        token: created.token,
        action: 'created',
      });
      await loadTokens();
    } catch (err) {
      handleApiError(err, 'No se pudo crear el token.');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveLimit = async (record: UserTokenRecord) => {
    setError(null);
    setFeedback(null);
    let parsedLimit: number | null;
    try {
      parsedLimit = parseDailyLimit(limitDrafts[record.id] ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Límite inválido.');
      return;
    }

    setRowBusy(record.id, 'limit');
    try {
      const updated = await updateAdminToken(record.id, { daily_limit: parsedLimit }, adminToken);
      setTokens((prev) =>
        prev.map((t) => (t.id === record.id ? { ...t, ...updated } : t)),
      );
      setLimitDrafts((prev) => ({
        ...prev,
        [record.id]: updated.daily_limit === null ? '' : String(updated.daily_limit),
      }));
      setFeedback(`Límite actualizado para "${record.name}".`);
    } catch (err) {
      handleApiError(err, 'No se pudo actualizar el límite diario.');
    } finally {
      setRowBusy(record.id, null);
    }
  };

  const handleToggleActive = async (record: UserTokenRecord) => {
    setError(null);
    setFeedback(null);
    setRowBusy(record.id, 'toggle');
    try {
      const updated = await updateAdminToken(
        record.id,
        { is_active: !record.is_active },
        adminToken,
      );
      setTokens((prev) =>
        prev.map((t) => (t.id === record.id ? { ...t, ...updated } : t)),
      );
      setFeedback(
        updated.is_active
          ? `Token "${record.name}" activado.`
          : `Token "${record.name}" desactivado.`,
      );
    } catch (err) {
      handleApiError(err, 'No se pudo cambiar el estado del token.');
    } finally {
      setRowBusy(record.id, null);
    }
  };

  const handleResetQuota = async (record: UserTokenRecord) => {
    setError(null);
    setFeedback(null);
    setRowBusy(record.id, 'reset');
    try {
      const res = await resetActorQuota(`token:${record.name}`, adminToken);
      setTokens((prev) =>
        prev.map((t) => (t.id === record.id ? { ...t, used_today: 0 } : t)),
      );
      setFeedback(res.message || `Cuota de hoy reseteada para "${record.name}".`);
    } catch (err) {
      handleApiError(err, 'No se pudo resetear la cuota del token.');
    } finally {
      setRowBusy(record.id, null);
    }
  };

  const handleConfirmExecute = async () => {
    if (!confirmAction) return;
    const { type, record } = confirmAction;
    setConfirmAction(null);
    setError(null);
    setFeedback(null);
    setRowBusy(record.id, type);

    try {
      if (type === 'rotate') {
        const rotated = await rotateAdminToken(record.id, adminToken);
        setTokens((prev) =>
          prev.map((t) => (t.id === record.id ? { ...t, ...rotated } : t)),
        );
        setCopied(false);
        setRevealed({
          name: rotated.name,
          token: rotated.token,
          action: 'rotated',
        });
      } else {
        await deleteAdminToken(record.id, adminToken);
        setTokens((prev) => prev.filter((t) => t.id !== record.id));
        setFeedback(`Token "${record.name}" eliminado permanentemente.`);
      }
    } catch (err) {
      handleApiError(
        err,
        type === 'rotate' ? 'No se pudo rotar el token.' : 'No se pudo eliminar el token.',
      );
    } finally {
      setRowBusy(record.id, null);
    }
  };

  const handleCopyRevealed = async () => {
    if (!revealed) return;
    try {
      await navigator.clipboard.writeText(revealed.token);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback silencioso
    }
  };

  const closeRevealedModal = () => {
    setRevealed(null);
    setCopied(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Create token card */}
      <div className="card">
        <div className="card-header">
          <h2>
            <Plus size={17} />
            Crear token de usuario
          </h2>
        </div>
        <div className="card-body">
          <form
            onSubmit={handleCreate}
            style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}
          >
            <div className="field" style={{ flex: '1 1 240px', marginBottom: 0 }}>
              <label htmlFor="new-token-name">Nombre</label>
              <input
                id="new-token-name"
                type="text"
                className="input"
                placeholder="Conservatorio-San-Vicente"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                disabled={creating}
                required
              />
            </div>

            <div className="field" style={{ flex: '0 1 220px', marginBottom: 0 }}>
              <label htmlFor="new-token-limit">Límite diario de páginas (opcional)</label>
              <input
                id="new-token-limit"
                type="number"
                min={1}
                step={1}
                className="input"
                placeholder="Vacío = ilimitado"
                value={newLimit}
                onChange={(e) => setNewLimit(e.target.value)}
                disabled={creating}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={creating || !newName.trim()}
            >
              {creating ? <Loader2 size={15} className="spin" /> : <KeyRound size={15} />}
              Crear token
            </button>
          </form>

          {feedback && (
            <div className="alert alert-success">
              <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{feedback}</span>
            </div>
          )}

          {error && (
            <div className="alert alert-danger">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>

      {/* Tokens table card */}
      <div className="card">
        <div className="card-header">
          <h2>
            <KeyRound size={17} />
            Tokens de usuarios
            <span className="badge badge-neutral">{tokens.length}</span>
          </h2>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={loadTokens}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            Actualizar
          </button>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Prefijo</th>
                <th>Uso hoy</th>
                <th>Límite diario</th>
                <th>Estado</th>
                <th>Último uso</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {tokens.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-subtle)' }}>
                    {loading ? 'Cargando tokens...' : 'No hay tokens de usuarios creados.'}
                  </td>
                </tr>
              ) : (
                tokens.map((t) => {
                  const busy = Boolean(busyIds[t.id]);
                  const draftValue = limitDrafts[t.id] ?? (t.daily_limit === null ? '' : String(t.daily_limit));
                  const currentLimitStr = t.daily_limit === null ? '' : String(t.daily_limit);
                  const limitChanged = draftValue.trim() !== currentLimitStr;
                  const usedToday = t.used_today ?? 0;

                  return (
                    <tr key={t.id}>
                      <td style={{ fontWeight: 600 }}>{t.name}</td>
                      <td className="mono" style={{ color: 'var(--text-muted)' }}>
                        {t.token_prefix}…
                      </td>
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <span className="mono">
                            {usedToday}
                            {t.daily_limit !== null ? ` / ${t.daily_limit}` : ''}
                          </span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={busy}
                            onClick={() => handleResetQuota(t)}
                            title={`Resetear cuota de hoy de ${t.name}`}
                          >
                            <RotateCcw size={12} />
                            Reset
                          </button>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <input
                            type="number"
                            min={1}
                            step={1}
                            className="input input-compact"
                            placeholder="Ilimitado"
                            value={draftValue}
                            disabled={busy}
                            onChange={(e) =>
                              setLimitDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                            }
                            aria-label={`Límite diario de ${t.name}`}
                          />
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={busy || !limitChanged}
                            onClick={() => handleSaveLimit(t)}
                            title="Guardar límite diario"
                          >
                            <Save size={13} />
                            Guardar
                          </button>
                        </div>
                      </td>
                      <td>
                        <label className="switch-wrap">
                          <input
                            type="checkbox"
                            className="switch-input"
                            checked={t.is_active}
                            disabled={busy}
                            onChange={() => handleToggleActive(t)}
                          />
                          <span className="switch-track" aria-hidden="true">
                            <span className="switch-thumb" />
                          </span>
                          <span className={`badge ${t.is_active ? 'badge-success' : 'badge-neutral'}`}>
                            {t.is_active ? 'Activo' : 'Inactivo'}
                          </span>
                        </label>
                      </td>
                      <td style={{ color: 'var(--text-muted)' }}>{formatDate(t.last_used_at)}</td>
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={busy}
                            onClick={() => setConfirmAction({ type: 'rotate', record: t })}
                            title="Rotar token (invalida el anterior)"
                          >
                            <RefreshCw size={13} />
                            Rotar
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={busy}
                            onClick={() => setConfirmAction({ type: 'delete', record: t })}
                            title="Eliminar token"
                          >
                            <Trash2 size={13} />
                            Eliminar
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* One-time reveal modal */}
      {revealed && (
        <div className="modal-backdrop">
          <div className="modal-card modal-card-lg" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h2>
                <KeyRound size={17} />
                {revealed.action === 'created'
                  ? `Token creado: ${revealed.name}`
                  : `Token rotado: ${revealed.name}`}
              </h2>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={closeRevealedModal}
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </div>

            <div className="card-body">
              <div className="alert alert-warning" style={{ marginTop: 0, marginBottom: 16 }}>
                <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>Copia este token ahora.</strong> Por seguridad el servidor solo almacena su
                  hash y <strong>no se podrá volver a ver</strong> cuando cierres esta ventana.
                </div>
              </div>

              <div className="token-reveal-box">
                <code className="mono">{revealed.token}</code>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleCopyRevealed}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? 'Copiado' : 'Copiar'}
                </button>
              </div>
            </div>

            <div className="modal-footer">
              <button type="button" className="btn btn-primary" onClick={closeRevealedModal}>
                Ya lo he guardado
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation modal for Rotate / Delete */}
      {confirmAction && (
        <div className="modal-backdrop" onClick={() => setConfirmAction(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h2>
                <AlertTriangle size={17} color="var(--warning)" />
                {confirmAction.type === 'rotate' ? 'Rotar token' : 'Eliminar token'}
              </h2>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setConfirmAction(null)}
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </div>

            <div className="card-body">
              {confirmAction.type === 'rotate' ? (
                <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                  Se generará un nuevo token para <strong>{confirmAction.record.name}</strong> y el
                  token anterior quedará <strong>invalidado inmediatamente</strong>.
                </p>
              ) : (
                <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                  ¿Seguro que quieres eliminar permanentemente el token de{' '}
                  <strong>{confirmAction.record.name}</strong>? Esta acción no se puede deshacer.
                </p>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmAction(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={`btn ${confirmAction.type === 'delete' ? 'btn-danger' : 'btn-primary'}`}
                onClick={handleConfirmExecute}
              >
                {confirmAction.type === 'rotate' ? 'Confirmar rotación' : 'Eliminar token'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
