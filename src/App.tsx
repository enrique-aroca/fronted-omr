import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  KeyRound,
  Loader2,
  Music4,
  Play,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import {
  adminLogin,
  adminLogout,
  ApiError,
  cancelJob,
  fetchAdminSession,
  fetchCapabilities,
  fetchJobStatus,
  submitTranscription,
  verifyUserToken,
} from './api/omrClient';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import { DropzoneUploader } from './components/DropzoneUploader';
import { ScoreViewer } from './components/ScoreViewer';
import type {
  JobResponse,
  ModelCapability,
  QueuedImageFile,
  QuotaInfo,
  TranscriptionPageResult,
} from './types/omr';

const USER_TOKEN_STORAGE_KEY = 'omr_frontend_user_token';
const POLL_INTERVAL_MS = 1200;
const BASE_PATH = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

function getRouteFromLocation(): 'transcribe' | 'admin' {
  const pathname = window.location.pathname.replace(/\/+$/, '');
  const relative =
    BASE_PATH && pathname.startsWith(BASE_PATH)
      ? pathname.slice(BASE_PATH.length)
      : pathname;
  return relative === '/admin' || relative.startsWith('/admin/') ? 'admin' : 'transcribe';
}

function buildRouteUrl(route: 'transcribe' | 'admin'): string {
  if (route === 'admin') {
    return `${BASE_PATH}/admin`;
  }
  return BASE_PATH ? `${BASE_PATH}/` : '/';
}

function formatResetTime(seconds: number): string {
  if (seconds <= 0) return '';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export default function App() {
  const [route, setRoute] = useState<'transcribe' | 'admin'>(() => getRouteFromLocation());
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Autenticación unificada:
  // - Token de usuario normal (omr_...) guardado en localStorage
  // - Sesión de administrador por cookie HttpOnly y/o credencial SOLO en memoria (nunca en localStorage)
  const [userToken, setUserToken] = useState<string>(
    () => localStorage.getItem(USER_TOKEN_STORAGE_KEY) || '',
  );
  const [isAdmin, setIsAdmin] = useState(false);
  const [checkingAdminSession, setCheckingAdminSession] = useState(true);
  const [memoryAdminToken, setMemoryAdminToken] = useState('');
  const [adminCookieActive, setAdminCookieActive] = useState(false);

  // Capabilities state
  const [models, setModels] = useState<ModelCapability[]>([]);
  const [loadingCaps, setLoadingCaps] = useState(true);
  const [serverError, setServerError] = useState<string | null>(null);
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [selectedEncoding, setSelectedEncoding] = useState<string>('musicxml');

  // Files state
  const [files, setFiles] = useState<QueuedImageFile[]>([]);
  const filesRef = useRef<QueuedImageFile[]>([]);
  filesRef.current = files;

  // Job & results state
  const [activeJob, setActiveJob] = useState<JobResponse | null>(null);
  const [results, setResults] = useState<TranscriptionPageResult[]>([]);
  const [resultModelId, setResultModelId] = useState<string | undefined>(undefined);
  const [quota, setQuota] = useState<QuotaInfo | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const pollTimerRef = useRef<number | null>(null);

  const navigate = useCallback((nextRoute: 'transcribe' | 'admin') => {
    const targetUrl = buildRouteUrl(nextRoute);
    if (window.location.pathname !== targetUrl) {
      window.history.pushState(null, '', targetUrl);
    }
    setRoute(nextRoute);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(getRouteFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Comprobar si ya existe una cookie de sesión de administrador al arrancar
  useEffect(() => {
    let cancelled = false;
    fetchAdminSession()
      .then((res) => {
        if (cancelled) return;
        if (res.authenticated) {
          setIsAdmin(true);
          setAdminCookieActive(true);
        }
      })
      .catch(() => {
        // Ignorar si la API aún no responde
      })
      .finally(() => {
        if (!cancelled) setCheckingAdminSession(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Si alguien entra directo a /admin sin ser admin, abrir el modal de acceso único
  useEffect(() => {
    if (!checkingAdminSession && route === 'admin' && !isAdmin) {
      setAuthModalOpen(true);
    }
  }, [checkingAdminSession, route, isAdmin]);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopPolling();
      setMemoryAdminToken('');
      filesRef.current.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    };
  }, [stopPolling]);

  // Token Bearer efectivo para peticiones /v1/* (si la cookie HttpOnly admin está activa, no hace falta Bearer)
  const activeApiBearer = isAdmin ? (adminCookieActive ? '' : memoryAdminToken) : userToken;
  // Token Bearer para /admin/* (vacío si la cookie HttpOnly funciona)
  const adminBearerForRequests = adminCookieActive ? undefined : memoryAdminToken || undefined;

  const loadCapabilities = useCallback(async () => {
    setLoadingCaps(true);
    setServerError(null);
    try {
      const caps = await fetchCapabilities(activeApiBearer);
      const enabledModels = caps.models || [];
      setModels(enabledModels);
      if (enabledModels.length) {
        setSelectedModelId((prev) => {
          if (prev && enabledModels.some((m) => m.id === prev)) return prev;
          return enabledModels[0].id;
        });
      } else {
        setSelectedModelId('');
      }
    } catch (err) {
      setServerError(
        err instanceof Error
          ? err.message
          : 'No se pudo conectar con el servicio.',
      );
    } finally {
      setLoadingCaps(false);
    }
  }, [activeApiBearer]);

  useEffect(() => {
    loadCapabilities();
  }, [loadCapabilities]);

  const selectedModel = useMemo(
    () => models.find((m) => m.id === selectedModelId) || models[0] || null,
    [models, selectedModelId],
  );

  const availableEncodings = useMemo(() => {
    if (!selectedModel) return ['musicxml'];
    const list = selectedModel.returns?.map((r) => r.encoding) || [selectedModel.encoding || 'musicxml'];
    return Array.from(new Set(list));
  }, [selectedModel]);

  useEffect(() => {
    if (!availableEncodings.includes(selectedEncoding)) {
      setSelectedEncoding(availableEncodings[0] || 'musicxml');
    }
  }, [availableEncodings, selectedEncoding]);

  const handleUnifiedLogin = useCallback(async (rawToken: string) => {
    const candidate = rawToken.trim();
    if (!candidate) return;

    // 1) Si no es un token de usuario (prefijo omr_), intentar login como administrador primero
    if (!candidate.startsWith('omr_')) {
      try {
        await adminLogin(candidate);
        const session = await fetchAdminSession().catch(() => ({
          authenticated: false,
          admin_configured: true,
        }));
        // Nunca guardar la clave de administrador en localStorage
        localStorage.removeItem(USER_TOKEN_STORAGE_KEY);
        setUserToken('');
        setQuota(null);
        const cookieWorks = Boolean(session.authenticated);
        setAdminCookieActive(cookieWorks);
        // Si la cookie HttpOnly está activa, no retener el secreto ni siquiera en memoria JS
        setMemoryAdminToken(cookieWorks ? '' : candidate);
        setIsAdmin(true);
        return;
      } catch (err) {
        // Si es 429 (bloqueo por intentos), mostrar el error directamente
        if (err instanceof ApiError && err.status === 429) {
          throw err;
        }
        // Si es 401/503, no es clave de admin -> intentar validar como token de usuario
        if (!(err instanceof ApiError && (err.status === 401 || err.status === 503))) {
          throw err;
        }
      }
    }

    // 2) Validar como token de usuario normal (omr_...)
    try {
      await verifyUserToken(candidate);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        throw new Error('Clave o token no válido.');
      }
      throw err;
    }

    if (isAdmin) {
      await adminLogout().catch(() => undefined);
    }
    setIsAdmin(false);
    setAdminCookieActive(false);
    setMemoryAdminToken('');
    setQuota(null);
    setUserToken(candidate);
    localStorage.setItem(USER_TOKEN_STORAGE_KEY, candidate);
    if (route === 'admin') {
      navigate('transcribe');
    }
  }, [isAdmin, route, navigate]);

  const handleUnifiedLogout = useCallback(async () => {
    if (isAdmin) {
      await adminLogout().catch(() => undefined);
    }
    setIsAdmin(false);
    setAdminCookieActive(false);
    setMemoryAdminToken('');
    setUserToken('');
    setQuota(null);
    localStorage.removeItem(USER_TOKEN_STORAGE_KEY);
    if (route === 'admin') {
      navigate('transcribe');
    }
  }, [isAdmin, route, navigate]);

  const handleAdminUnauthorized = useCallback(() => {
    setIsAdmin(false);
    setAdminCookieActive(false);
    setMemoryAdminToken('');
    navigate('transcribe');
    setAuthModalOpen(true);
  }, [navigate]);

  const handleAddFiles = (incoming: File[]) => {
    const wrapped: QueuedImageFile[] = incoming.map((file) => ({
      id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setFiles((prev) => [...prev, ...wrapped]);
  };

  const handleRemoveFile = (id: string) => {
    setFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const handleMoveFile = (index: number, direction: -1 | 1) => {
    setFiles((prev) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, moved);
      return copy;
    });
  };

  const handleClearFiles = () => {
    files.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    setFiles([]);
  };

  const pollJob = useCallback(
    async (jobId: string) => {
      try {
        const status = await fetchJobStatus(jobId, activeApiBearer);
        setActiveJob(status);

        if (status.status === 'succeeded') {
          stopPolling();
          const pageResults = status.result?.results || [];
          setResults(pageResults);
          setResultModelId(status.model || status.result?.model?.id);
          return;
        }
        if (status.status === 'failed') {
          stopPolling();
          setJobError(status.error || 'El trabajo falló durante la transcripción.');
          return;
        }
        if (status.status === 'cancelled') {
          stopPolling();
          return;
        }

        pollTimerRef.current = window.setTimeout(() => {
          pollJob(jobId);
        }, POLL_INTERVAL_MS);
      } catch (err) {
        stopPolling();
        setJobError(err instanceof Error ? err.message : 'Error consultando el estado del trabajo.');
      }
    },
    [activeApiBearer, stopPolling],
  );

  const isRunning =
    submitting || activeJob?.status === 'queued' || activeJob?.status === 'running';
  const noModelsAvailable = !loadingCaps && !serverError && models.length === 0;

  const handleStartTranscription = async () => {
    if (!files.length || !selectedModel) return;
    stopPolling();
    setSubmitting(true);
    setJobError(null);
    setActiveJob(null);

    try {
      const { job, quota: updatedQuota } = await submitTranscription({
        files: files.map((f) => f.file),
        modelId: selectedModel.id,
        encoding: selectedEncoding,
        kind: selectedModel.kind || 'score',
        token: activeApiBearer,
        idempotencyKey: crypto.randomUUID(),
      });

      if (updatedQuota) {
        setQuota(updatedQuota);
      }
      setActiveJob(job);
      pollTimerRef.current = window.setTimeout(() => {
        pollJob(job.id);
      }, 600);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.quota) setQuota(err.quota);
        setJobError(err.message);
        if (err.status === 503) {
          void loadCapabilities();
        }
      } else {
        setJobError(err instanceof Error ? err.message : 'Error al enviar las imágenes.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelJob = async () => {
    if (!activeJob?.id) return;
    stopPolling();
    try {
      const res = await cancelJob(activeJob.id, activeApiBearer);
      setActiveJob(res);
    } catch (err) {
      setJobError(err instanceof Error ? err.message : 'No se pudo cancelar el trabajo.');
    }
  };

  const progressPercent = activeJob?.progress?.percent ?? 0;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <button
            type="button"
            className="brand brand-btn"
            onClick={() => navigate('transcribe')}
          >
            <div className="brand-icon">
              <Music4 size={18} />
            </div>
            <h1>Musicdocs</h1>
          </button>

          {isAdmin && (
            <nav className="nav-tabs" aria-label="Navegación principal">
              <button
                type="button"
                className={`nav-tab ${route === 'transcribe' ? 'active' : ''}`}
                onClick={() => navigate('transcribe')}
              >
                <SlidersHorizontal size={15} />
                Transcribir
              </button>
              <button
                type="button"
                className={`nav-tab ${route === 'admin' ? 'active' : ''}`}
                onClick={() => navigate('admin')}
              >
                <Shield size={15} />
                Administración
              </button>
            </nav>
          )}

          <div className="topbar-actions">
            {loadingCaps ? (
              <span className="badge badge-neutral">
                <Loader2 size={12} className="spin" />
                Conectando
              </span>
            ) : serverError ? (
              <button type="button" className="btn btn-danger btn-sm" onClick={loadCapabilities}>
                <RefreshCw size={13} />
                Reintentar
              </button>
            ) : null}

            {quota && !isAdmin && (
              <span
                className={`badge ${quota.remaining === 0 ? 'badge-danger' : 'badge-neutral'}`}
                title={
                  quota.reset_in_seconds
                    ? `Se reinicia en ${formatResetTime(quota.reset_in_seconds)}`
                    : undefined
                }
              >
                {quota.remaining}/{quota.limit} págs.
              </span>
            )}

            <button
              type="button"
              className={`btn btn-sm ${isAdmin || userToken ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setAuthModalOpen(true)}
            >
              <KeyRound size={14} />
              {isAdmin ? 'Admin' : userToken ? 'Token activo' : 'Acceso'}
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        {route === 'admin' && isAdmin ? (
          <AdminPanel
            adminToken={adminBearerForRequests}
            onUnauthorized={handleAdminUnauthorized}
            onModelsChanged={() => {
              void loadCapabilities();
            }}
          />
        ) : route === 'admin' && checkingAdminSession ? (
          <div className="card">
            <div className="empty-state" style={{ minHeight: 320 }}>
              <Loader2 size={24} className="spin" color="var(--text-muted)" />
              <p style={{ marginTop: 12 }}>Comprobando sesión...</p>
            </div>
          </div>
        ) : (
          <>
            {serverError && (
              <div className="alert alert-danger" style={{ marginTop: 0, marginBottom: 20 }}>
                <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ flex: 1 }}>
                  <strong>Servicio no disponible</strong>
                  <div style={{ marginTop: 2 }}>{serverError}</div>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={loadCapabilities}>
                  <RefreshCw size={14} />
                  Reintentar
                </button>
              </div>
            )}

            <div className="workspace-grid">
              {/* Left panel: controls & upload */}
              <section className="card">
                <div className="card-header">
                  <h2>Transcripción</h2>
                </div>

                <div className="card-body">
                  {noModelsAvailable && (
                    <div className="alert alert-warning" style={{ marginTop: 0, marginBottom: 16 }}>
                      <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                      <div style={{ flex: 1 }}>
                        <strong>No hay modelos disponibles temporalmente</strong>
                        <div style={{ marginTop: 2 }}>
                          Inténtalo de nuevo más tarde.
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={loadCapabilities}
                      >
                        <RefreshCw size={13} />
                        Actualizar
                      </button>
                    </div>
                  )}

                  <div className="field">
                    <label htmlFor="model-select">Modelo</label>
                    <select
                      id="model-select"
                      className="select"
                      value={selectedModel?.id || ''}
                      onChange={(e) => setSelectedModelId(e.target.value)}
                      disabled={isRunning || models.length === 0}
                    >
                      {models.length === 0 ? (
                        <option value="">
                          {loadingCaps ? 'Cargando modelos...' : 'Sin modelos disponibles'}
                        </option>
                      ) : (
                        models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.id}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div className="field">
                    <label>Formato</label>
                    <div className="format-pills">
                      {availableEncodings.map((enc) => (
                        <button
                          key={enc}
                          type="button"
                          disabled={isRunning || models.length === 0}
                          className={`format-pill ${selectedEncoding === enc ? 'active' : ''}`}
                          onClick={() => setSelectedEncoding(enc)}
                        >
                          {enc === 'musicxml' ? 'MusicXML' : enc === 'kern' ? '**kern' : enc}
                        </button>
                      ))}
                    </div>
                  </div>

                  <DropzoneUploader
                    files={files}
                    disabled={isRunning || noModelsAvailable}
                    onAddFiles={handleAddFiles}
                    onRemoveFile={handleRemoveFile}
                    onMoveFile={handleMoveFile}
                    onClearAll={handleClearFiles}
                  />

                  <div style={{ display: 'flex', gap: 10 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-full"
                      disabled={isRunning || files.length === 0 || !selectedModel || noModelsAvailable}
                      onClick={handleStartTranscription}
                    >
                      {isRunning ? (
                        <>
                          <Loader2 size={16} className="spin" />
                          Procesando...
                        </>
                      ) : (
                        <>
                          <Play size={16} />
                          Transcribir {files.length > 0 ? `(${files.length} pág.)` : ''}
                        </>
                      )}
                    </button>

                    {isRunning && activeJob?.id && (
                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={handleCancelJob}
                        title="Cancelar trabajo"
                      >
                        <Square size={15} />
                        Cancelar
                      </button>
                    )}
                  </div>

                  {activeJob && (
                    <div className="progress-box">
                      <div className="progress-header">
                        <span>
                          Estado:{' '}
                          <strong style={{ textTransform: 'capitalize' }}>
                            {activeJob.status === 'queued'
                              ? 'En cola'
                              : activeJob.status === 'running'
                                ? 'Transcribiendo'
                                : activeJob.status === 'succeeded'
                                  ? 'Completado'
                                  : activeJob.status === 'cancelled'
                                    ? 'Cancelado'
                                    : 'Error'}
                          </strong>
                        </span>
                        <span>
                          {activeJob.progress
                            ? `${activeJob.progress.current}/${activeJob.progress.total} (${Math.round(progressPercent)}%)`
                            : ''}
                        </span>
                      </div>
                      <div className="progress-track">
                        <div
                          className="progress-fill"
                          style={{
                            width: `${activeJob.status === 'succeeded' ? 100 : Math.max(progressPercent, activeJob.status === 'queued' ? 8 : 12)}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {jobError && (
                    <div className="alert alert-danger">
                      <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>{jobError}</span>
                    </div>
                  )}
                </div>
              </section>

              {/* Right panel: score viewer */}
              <section>
                <ScoreViewer results={results} modelId={resultModelId} />
              </section>
            </div>
          </>
        )}
      </main>

      <AuthModal
        open={authModalOpen}
        isAdmin={isAdmin}
        hasUserToken={Boolean(userToken)}
        onLogin={handleUnifiedLogin}
        onLogout={handleUnifiedLogout}
        onClose={() => {
          setAuthModalOpen(false);
          if (route === 'admin' && !isAdmin) {
            navigate('transcribe');
          }
        }}
      />
    </div>
  );
}
