import { useEffect, useState } from 'react';
import { AlertCircle, KeyRound, Loader2, LogOut, ShieldCheck, X } from 'lucide-react';

interface AuthModalProps {
  open: boolean;
  isAdmin: boolean;
  hasUserToken: boolean;
  onLogin: (token: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onClose: () => void;
}

export function AuthModal({
  open,
  isAdmin,
  hasUserToken,
  onLogin,
  onLogout,
  onClose,
}: AuthModalProps) {
  const [value, setValue] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setValue('');
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const isSignedIn = isAdmin || hasUserToken;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = value.trim();
    if (!clean) return;
    setSubmitting(true);
    setError(null);
    try {
      await onLogin(clean);
      setValue('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    setError(null);
    try {
      await onLogout();
      setValue('');
      onClose();
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="card-header">
          <h2>
            <KeyRound size={17} />
            Acceso
          </h2>
          <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="card-body">
            {isSignedIn && (
              <div style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className={`badge ${isAdmin ? 'badge-success' : 'badge-neutral'}`}>
                  {isAdmin ? 'Sesión de administrador activa' : 'Token de usuario activo'}
                </span>
              </div>
            )}

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="unified-token-input">Clave o token</label>
              <input
                id="unified-token-input"
                type="password"
                className="input mono"
                placeholder="Introduce tu token (omr_...) o clave"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                disabled={submitting || loggingOut}
                autoComplete="off"
                autoFocus
              />
            </div>

            {error && (
              <div className="alert alert-danger">
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className="modal-footer">
            {isSignedIn && (
              <button
                type="button"
                className="btn btn-danger"
                style={{ marginRight: 'auto' }}
                disabled={submitting || loggingOut}
                onClick={handleLogout}
              >
                {loggingOut ? <Loader2 size={15} className="spin" /> : <LogOut size={15} />}
                Cerrar sesión
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting || loggingOut}
              onClick={onClose}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || loggingOut || !value.trim()}
            >
              {submitting ? <Loader2 size={15} className="spin" /> : <ShieldCheck size={15} />}
              Entrar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
