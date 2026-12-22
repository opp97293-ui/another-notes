import React, { useEffect, useState } from 'react';
import {
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  ShieldCheck,
  Loader2,
  ArrowRight,
  Settings,
  RefreshCw,
} from 'lucide-react';

interface TeamAuthGateProps {
  needsSetup: boolean;
  needsEnvConfig?: boolean;
  initialNotice?: string | null;
  onRetryStatus?: () => void;
  onAuthenticated: (result: {
    token: string;
    username: string;
    studentAppUrl: string;
  }) => void;
}

export const TeamAuthGate: React.FC<TeamAuthGateProps> = ({
  needsSetup,
  needsEnvConfig = false,
  initialNotice,
  onRetryStatus,
  onAuthenticated,
}) => {
  const [isSetupMode, setIsSetupMode] = useState(needsSetup);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialNotice || null);

  useEffect(() => {
    setIsSetupMode(needsSetup);
  }, [needsSetup]);

  if (needsEnvConfig) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-4 py-10">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-6 py-5 border-b border-slate-200 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900 leading-tight">
                Set Team Login in Vercel Settings
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Serverless deployments store your Team ID &amp; Password via Environment Variables.
              </p>
            </div>
          </div>

          <div className="p-6 space-y-4 text-xs text-slate-700 leading-relaxed">
            <ol className="space-y-2.5 list-decimal pl-4">
              <li>
                Open your project in the <span className="font-semibold text-slate-900">Vercel Dashboard</span> and go to{' '}
                <span className="font-semibold text-slate-900">Settings &rarr; Environment Variables</span>.
              </li>
              <li>
                Add two variables:
                <div className="mt-1.5 bg-slate-50 border border-slate-200 rounded-lg p-2.5 font-mono text-slate-800 space-y-1">
                  <div>ADMIN_USERNAME = your chosen Team ID</div>
                  <div>ADMIN_PASSWORD = your chosen Password</div>
                </div>
              </li>
              <li>
                Go to <span className="font-semibold text-slate-900">Deployments &rarr; Redeploy</span> so the new variables take effect, then reload this page to sign in.
              </li>
            </ol>

            {onRetryStatus && (
              <button
                type="button"
                onClick={onRetryStatus}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Check Configuration Again</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setErrorMsg('Please enter both Team ID and Password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint = isSetupMode ? '/api/auth/setup' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: trimmedUser,
          password,
        }),
      });

      const data = (await res.json()) as {
        token?: string;
        username?: string;
        studentAppUrl?: string;
        error?: string;
      };

      if (res.status === 409 && isSetupMode) {
        setIsSetupMode(false);
        setErrorMsg('Team credentials are already set. Click "Unlock Team Panel" below to sign in.');
        return;
      }

      if (!res.ok || !data.token || !data.username) {
        setErrorMsg(data.error || 'Authentication failed. Please check your credentials.');
        return;
      }

      onAuthenticated({
        token: data.token,
        username: data.username,
        studentAppUrl: data.studentAppUrl || '',
      });
    } catch {
      setErrorMsg('Could not connect to the authentication server. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            {isSetupMode ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <Lock className="w-5 h-5" />
            )}
          </div>
          <div>
            <h1 className="font-display text-lg font-bold text-slate-900 leading-tight">
              {isSetupMode ? 'Set Up Team Panel Lock' : 'DriveVault Team Panel'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isSetupMode
                ? 'Choose your Team ID and Password to lock this workspace.'
                : 'Sign in with your Team ID and Password to manage files and create links.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {errorMsg && (
            <div
              className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 flex items-start gap-2 text-xs text-red-900"
              role="alert"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="team-auth-username"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Team ID
            </label>
            <input
              id="team-auth-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter Team ID"
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
              required
            />
          </div>

          <div>
            <label
              htmlFor="team-auth-password"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="team-auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSetupMode ? 'Create password (min 6 chars)' : 'Enter password'}
                className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ArrowRight className="w-4 h-4" />
            )}
            <span>
              {isSubmitting
                ? 'Verifying...'
                : isSetupMode
                ? 'Save Credentials & Unlock'
                : 'Unlock Team Panel'}
            </span>
          </button>

          <div className="pt-1 flex items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              {isSetupMode
                ? 'Already set up credentials?'
                : 'Need first-time setup?'}
            </span>
            <button
              type="button"
              onClick={() => {
                setIsSetupMode((prev) => !prev);
                setErrorMsg(null);
              }}
              className="font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              {isSetupMode ? 'Sign in instead' : 'Switch to Setup'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
