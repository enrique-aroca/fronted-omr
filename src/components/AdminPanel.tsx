import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Cpu,
  Gauge,
  KeyRound,
  MapPin,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import {
  extractIpFromActor,
  getCachedIpLocation,
  lookupIpLocation,
  type GeoLocationInfo,
} from '../api/ipGeo';
import { ApiError, fetchUsageEvents, resetActorQuota } from '../api/omrClient';
import type { UsageEvent } from '../types/omr';
import { AdminModelsTab } from './AdminModelsTab';
import { AdminQuotaTab } from './AdminQuotaTab';
import { AdminTokensTab } from './AdminTokensTab';

type AdminSubTab = 'tokens' | 'models' | 'quota' | 'usage';

interface AdminPanelProps {
  adminToken?: string;
  onUnauthorized: () => void;
  onModelsChanged?: () => void;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-ES', {
    dateStyle: 'short',
    timeStyle: 'medium',
  });
}

function formatDuration(ms: number | null): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'succeeded':
      return 'badge badge-success';
    case 'failed':
      return 'badge badge-danger';
    case 'running':
    case 'queued':
      return 'badge badge-accent';
    case 'cancelled':
      return 'badge badge-warning';
    default:
      return 'badge badge-neutral';
  }
}

export function AdminPanel({
  adminToken,
  onUnauthorized,
  onModelsChanged,
}: AdminPanelProps) {
  const [subTab, setSubTab] = useState<AdminSubTab>('tokens');

  // Usage tab state
  const [events, setEvents] = useState<UsageEvent[]>([]);
  const [limit, setLimit] = useState(50);
  const [actorFilter, setActorFilter] = useState('');
  const [resetActorInput, setResetActorInput] = useState('');
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [resettingActor, setResettingActor] = useState<string | null>(null);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [usageFeedback, setUsageFeedback] = useState<string | null>(null);
  const [geoMap, setGeoMap] = useState<Record<string, GeoLocationInfo | 'loading' | 'unknown'>>({});

  const loadUsage = useCallback(async () => {
    setLoadingUsage(true);
    setUsageError(null);
    try {
      const res = await fetchUsageEvents({
        limit,
        actor: actorFilter || undefined,
        token: adminToken,
      });
      setEvents(res.events || []);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        onUnauthorized();
        return;
      }
      setUsageError(err instanceof Error ? err.message : 'No se pudieron cargar los registros.');
      setEvents([]);
    } finally {
      setLoadingUsage(false);
    }
  }, [limit, actorFilter, adminToken, onUnauthorized]);

  useEffect(() => {
    if (subTab === 'usage') {
      loadUsage();
    }
  }, [subTab, loadUsage]);

  useEffect(() => {
    const uniqueIps = Array.from(
      new Set(
        events
          .map((ev) => extractIpFromActor(ev.actor))
          .filter((ip): ip is string => Boolean(ip)),
      ),
    );
    if (!uniqueIps.length) return;

    let cancelled = false;
    const initialUpdates: Record<string, GeoLocationInfo | 'loading'> = {};
    const toFetch: string[] = [];

    for (const ip of uniqueIps) {
      const cached = getCachedIpLocation(ip);
      if (cached) {
        initialUpdates[ip] = cached;
      } else {
        initialUpdates[ip] = 'loading';
        toFetch.push(ip);
      }
    }

    setGeoMap((prev) => ({ ...prev, ...initialUpdates }));
    if (!toFetch.length) return;

    (async () => {
      const batchSize = 5;
      for (let i = 0; i < toFetch.length; i += batchSize) {
        if (cancelled) return;
        const batch = toFetch.slice(i, i + batchSize);
        const resolved = await Promise.all(
          batch.map(async (ip) => ({ ip, info: await lookupIpLocation(ip) })),
        );
        if (cancelled) return;
        setGeoMap((prev) => {
          const next = { ...prev };
          for (const { ip, info } of resolved) {
            next[ip] = info || 'unknown';
          }
          return next;
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [events]);

  const handleResetQuota = async (targetActor: string) => {
    const cleanActor = targetActor.trim();
    if (!cleanActor) return;
    setResettingActor(cleanActor);
    setUsageError(null);
    setUsageFeedback(null);
    try {
      const res = await resetActorQuota(cleanActor, adminToken);
      setUsageFeedback(res.message || `Cuota reseteada para '${cleanActor}'.`);
      if (cleanActor === resetActorInput.trim()) {
        setResetActorInput('');
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        onUnauthorized();
        return;
      }
      setUsageError(err instanceof Error ? err.message : 'Error al resetear la cuota.');
    } finally {
      setResettingActor(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Admin sub-navigation bar */}
      <div className="admin-header-bar">
        <div className="nav-tabs" role="tablist" aria-label="Secciones de administración">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'tokens'}
            className={`nav-tab ${subTab === 'tokens' ? 'active' : ''}`}
            onClick={() => setSubTab('tokens')}
          >
            <KeyRound size={15} />
            Tokens de usuarios
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'models'}
            className={`nav-tab ${subTab === 'models' ? 'active' : ''}`}
            onClick={() => setSubTab('models')}
          >
            <Cpu size={15} />
            Modelos
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'quota'}
            className={`nav-tab ${subTab === 'quota' ? 'active' : ''}`}
            onClick={() => setSubTab('quota')}
          >
            <Gauge size={15} />
            Cuota Lite
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'usage'}
            className={`nav-tab ${subTab === 'usage' ? 'active' : ''}`}
            onClick={() => setSubTab('usage')}
          >
            <Activity size={15} />
            Uso reciente
          </button>
        </div>
      </div>

      {subTab === 'tokens' && (
        <AdminTokensTab adminToken={adminToken} onUnauthorized={onUnauthorized} />
      )}

      {subTab === 'models' && (
        <AdminModelsTab
          adminToken={adminToken}
          onUnauthorized={onUnauthorized}
          onModelsChanged={onModelsChanged}
        />
      )}

      {subTab === 'quota' && (
        <AdminQuotaTab adminToken={adminToken} onUnauthorized={onUnauthorized} />
      )}

      {subTab === 'usage' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Reset quota card */}
          <div className="card">
            <div className="card-header">
              <h2>
                <RotateCcw size={17} />
                Resetear cuota
              </h2>
            </div>
            <div className="card-body">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleResetQuota(resetActorInput);
                }}
                style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}
              >
                <div className="field" style={{ flex: '1 1 280px', marginBottom: 0 }}>
                  <label htmlFor="reset-actor-input">Actor</label>
                  <input
                    id="reset-actor-input"
                    type="text"
                    className="input mono"
                    placeholder="ip:... o token:..."
                    value={resetActorInput}
                    onChange={(e) => setResetActorInput(e.target.value)}
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!resetActorInput.trim() || resettingActor !== null}
                >
                  <RotateCcw size={15} />
                  Resetear cuota
                </button>
              </form>

              {usageFeedback && (
                <div className="alert alert-success">
                  <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{usageFeedback}</span>
                </div>
              )}

              {usageError && (
                <div className="alert alert-danger">
                  <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{usageError}</span>
                </div>
              )}
            </div>
          </div>

          {/* Usage table card */}
          <div className="card">
            <div className="card-header">
              <h2>
                <Activity size={17} />
                Registro de uso
                <span className="badge badge-neutral">{events.length}</span>
              </h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={loadUsage}
                disabled={loadingUsage}
              >
                <RefreshCw size={14} className={loadingUsage ? 'spin' : ''} />
                Actualizar
              </button>
            </div>

            <div className="card-body">
              <div className="admin-toolbar">
                <div className="field" style={{ flex: '1 1 240px', marginBottom: 0 }}>
                  <label htmlFor="filter-actor">Filtrar por actor</label>
                  <input
                    id="filter-actor"
                    type="text"
                    className="input mono"
                    placeholder="ip:... o token:..."
                    value={actorFilter}
                    onChange={(e) => setActorFilter(e.target.value)}
                  />
                </div>

                <div className="field" style={{ width: 140, marginBottom: 0 }}>
                  <label htmlFor="filter-limit">Límite</label>
                  <select
                    id="filter-limit"
                    className="select"
                    value={limit}
                    onChange={(e) => setLimit(Number(e.target.value))}
                  >
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value={250}>250</option>
                  </select>
                </div>

                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={loadUsage}
                  disabled={loadingUsage}
                >
                  Aplicar filtros
                </button>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Tier</th>
                      <th>Actor</th>
                      <th>Ubicación</th>
                      <th>Modelo</th>
                      <th>Págs.</th>
                      <th>Estado</th>
                      <th>Duración</th>
                      <th>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {events.length === 0 ? (
                      <tr>
                        <td
                          colSpan={9}
                          style={{ textAlign: 'center', padding: 28, color: 'var(--text-subtle)' }}
                        >
                          {loadingUsage
                            ? 'Cargando eventos...'
                            : 'No hay eventos de uso registrados.'}
                        </td>
                      </tr>
                    ) : (
                      events.map((ev) => {
                        const ip = extractIpFromActor(ev.actor);
                        const geo = ip ? geoMap[ip] : undefined;
                        return (
                          <tr key={ev.id}>
                            <td>{formatDate(ev.created_at)}</td>
                            <td>
                              <span className="badge badge-neutral">{ev.tier}</span>
                            </td>
                            <td className="mono">{ev.actor}</td>
                            <td>
                              {!ip ? (
                                <span style={{ color: 'var(--text-subtle)' }}>—</span>
                              ) : geo === 'loading' || geo === undefined ? (
                                <span style={{ color: 'var(--text-subtle)' }}>…</span>
                              ) : geo === 'unknown' ? (
                                <span style={{ color: 'var(--text-subtle)' }}>—</span>
                              ) : (
                                <span
                                  title={geo.detail}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    color: geo.isLocal ? 'var(--text-subtle)' : 'var(--text)',
                                  }}
                                >
                                  <MapPin
                                    size={13}
                                    style={{ flexShrink: 0, color: 'var(--text-subtle)' }}
                                  />
                                  {geo.label}
                                </span>
                              )}
                            </td>
                            <td className="mono">{ev.model}</td>
                            <td>{ev.pages}</td>
                            <td>
                              <span className={statusBadgeClass(ev.status)}>{ev.status}</span>
                            </td>
                            <td>{formatDuration(ev.duration_ms)}</td>
                            <td>
                              {ev.actor !== 'admin' ? (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={resettingActor === ev.actor}
                                  onClick={() => handleResetQuota(ev.actor)}
                                  title={`Resetear cuota de ${ev.actor}`}
                                >
                                  <RotateCcw size={13} />
                                  Reset
                                </button>
                              ) : (
                                <span style={{ color: 'var(--text-subtle)' }}>—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
