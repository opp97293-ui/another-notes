/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import {
  clearCachedToken,
  googleSignIn,
  initAuth,
  logout,
} from './utils/firebaseAuth';
import { formatAuthError, type FormattedAuthNotice } from './utils/authErrors';
import {
  clearAllCachedDriveIndexes,
  loadActiveFolderUrl,
  persistActiveFolderUrl,
} from './utils/savedFolders';
import {
  decodeSharePack,
  readSharePackTokenFromSearch,
  type SharePackPayload,
} from './utils/sharePack';
import { AuthenticatedWorkspace } from './components/AuthenticatedWorkspace';
import { StudentPackView } from './components/StudentPackView';
import { TeamAuthGate } from './components/TeamAuthGate';

interface AuthServerStatus {
  appMode: 'team' | 'student';
  configured: boolean;
  needsSetup: boolean;
  needsEnvConfig: boolean;
  shortenerConfigured?: boolean;
  studentAppUrl: string;
}

const BUILD_APP_MODE: 'team' | 'student' =
  import.meta.env.VITE_APP_MODE === 'student' ? 'student' : 'team';

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<FormattedAuthNotice | null>(null);
  const [folderUrlInput] = useState(() => loadActiveFolderUrl());

  // Team ID + Password session held strictly in React memory (never localStorage/sessionStorage)
  const [teamToken, setTeamToken] = useState<string | null>(null);
  const [teamUsername, setTeamUsername] = useState<string>('');
  const [teamAuthNotice, setTeamAuthNotice] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthServerStatus | null>(() =>
    BUILD_APP_MODE === 'student'
      ? {
          appMode: 'student',
          configured: true,
          needsSetup: false,
          needsEnvConfig: false,
          studentAppUrl: '',
        }
      : null
  );

  const [packToken, setPackToken] = useState<string | null>(() =>
    typeof window !== 'undefined'
      ? readSharePackTokenFromSearch(window.location.search)
      : null
  );
  const [decodedPack, setDecodedPack] = useState<SharePackPayload | null>(null);
  const [isDecodingPack, setIsDecodingPack] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? Boolean(readSharePackTokenFromSearch(window.location.search))
      : false
  );
  const [isInvalidPack, setIsInvalidPack] = useState(false);

  const fetchAuthStatus = useCallback(() => {
    if (BUILD_APP_MODE === 'student') return;
    fetch('/api/auth/status')
      .then((res) => res.json())
      .then((data: Partial<AuthServerStatus>) => {
        setAuthStatus({
          appMode: data.appMode === 'student' ? 'student' : 'team',
          configured: Boolean(data.configured),
          needsSetup: Boolean(data.needsSetup),
          needsEnvConfig: Boolean(data.needsEnvConfig),
          shortenerConfigured: Boolean(data.shortenerConfigured),
          studentAppUrl: typeof data.studentAppUrl === 'string' ? data.studentAppUrl : '',
        });
      })
      .catch(() => {
        setAuthStatus({
          appMode: BUILD_APP_MODE,
          configured: true,
          needsSetup: false,
          needsEnvConfig: false,
          studentAppUrl: '',
        });
      });
  }, []);

  // Check server-configured mode (team vs student) and whether first-run setup is needed
  useEffect(() => {
    fetchAuthStatus();
  }, [fetchAuthStatus]);

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
      },
      () => {
        setUser(null);
        setToken(null);
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      setPackToken(readSharePackTokenFromSearch(window.location.search));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (!packToken) {
      setDecodedPack(null);
      setIsInvalidPack(false);
      setIsDecodingPack(false);
      return;
    }

    let cancelled = false;
    setIsDecodingPack(true);
    setIsInvalidPack(false);

    decodeSharePack(packToken)
      .then((payload) => {
        if (cancelled) return;
        if (!payload) {
          setDecodedPack(null);
          setIsInvalidPack(true);
        } else {
          setDecodedPack(payload);
          setIsInvalidPack(false);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setDecodedPack(null);
        setIsInvalidPack(true);
      })
      .finally(() => {
        if (!cancelled) setIsDecodingPack(false);
      });

    return () => {
      cancelled = true;
    };
  }, [packToken]);

  const handleLogin = useCallback(async (): Promise<string | null> => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn(user?.email);
      if (result) {
        setToken(result.accessToken);
        setUser(result.user);
        return result.accessToken;
      }
      return null;
    } catch (err) {
      console.error('Sign-in failed:', err);
      setAuthNotice(formatAuthError(err));
      return null;
    } finally {
      setIsLoggingIn(false);
    }
  }, [user?.email]);

  const handleSignOut = async () => {
    await logout();
    clearAllCachedDriveIndexes();
    setUser(null);
    setToken(null);
    setAuthNotice(null);
  };

  const handleSessionExpired = useCallback((message: string) => {
    clearCachedToken();
    setToken(null);
    setAuthNotice({
      message,
      showOpenInNewTabHint: false,
    });
  }, []);

  const handleDismissNotice = useCallback(() => {
    setAuthNotice(null);
  }, []);

  const handleActiveFolderChange = useCallback((url: string) => {
    persistActiveFolderUrl(url);
  }, []);

  const handleOpenFullWorkspace = useCallback(() => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('pack');
      url.searchParams.delete('share');
      window.history.replaceState({}, '', url.toString());
    }
    setPackToken(null);
    setDecodedPack(null);
    setIsInvalidPack(false);
  }, []);

  const handleTeamAuthenticated = useCallback(
    (result: { token: string; username: string; studentAppUrl: string }) => {
      setTeamToken(result.token);
      setTeamUsername(result.username);
      setTeamAuthNotice(null);
      setAuthStatus((prev) =>
        prev
          ? {
              ...prev,
              configured: true,
              needsSetup: false,
              needsEnvConfig: false,
              studentAppUrl: result.studentAppUrl || prev.studentAppUrl,
            }
          : {
              appMode: 'team',
              configured: true,
              needsSetup: false,
              needsEnvConfig: false,
              studentAppUrl: result.studentAppUrl,
            }
      );
    },
    []
  );

  const handleLockTeamPanel = useCallback(() => {
    setTeamToken(null);
    setTeamUsername('');
    setTeamAuthNotice(null);
  }, []);

  const handleTeamSessionExpired = useCallback((message: string) => {
    setTeamToken(null);
    setTeamUsername('');
    setTeamAuthNotice(message);
  }, []);

  const effectiveAppMode = authStatus?.appMode || BUILD_APP_MODE;

  // 1. If a student pack link (?pack=...) is opened, render the clean Student Download page
  if (packToken) {
    if (isDecodingPack) {
      return (
        <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-600">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
          <p className="text-xs font-medium">Opening shared download pack...</p>
        </div>
      );
    }

    return (
      <StudentPackView
        pack={decodedPack}
        isInvalidPack={isInvalidPack}
        allowBrowseAll={effectiveAppMode === 'team' && Boolean(teamToken)}
        accessToken={token}
        onOpenFullWorkspace={handleOpenFullWorkspace}
        onSignIn={handleLogin}
        isSigningIn={isLoggingIn}
        onSessionExpired={handleSessionExpired}
      />
    );
  }

  // 2. Student-Only Domain with no ?pack= parameter -> Locked Student Portal notice (never exposes team workspace)
  if (effectiveAppMode === 'student') {
    return (
      <StudentPackView
        pack={null}
        isInvalidPack={false}
        isMissingLink={true}
        allowBrowseAll={false}
        accessToken={null}
        onOpenFullWorkspace={handleOpenFullWorkspace}
        onSignIn={handleLogin}
        isSigningIn={false}
        onSessionExpired={handleSessionExpired}
      />
    );
  }

  // 3. Team Panel Domain: Wait briefly for server auth status
  if (!authStatus) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
        <p className="text-xs font-medium">Checking workspace access...</p>
      </div>
    );
  }

  // 4. Require Team ID + Password before revealing folders, search, or saved links
  if (!teamToken) {
    return (
      <TeamAuthGate
        needsSetup={authStatus.needsSetup}
        needsEnvConfig={authStatus.needsEnvConfig}
        initialNotice={teamAuthNotice}
        onRetryStatus={fetchAuthStatus}
        onAuthenticated={handleTeamAuthenticated}
      />
    );
  }

  return (
    <AuthenticatedWorkspace
      teamUsername={teamUsername}
      teamToken={teamToken}
      defaultStudentBaseUrl={authStatus.studentAppUrl}
      shortenerConfigured={Boolean(authStatus.shortenerConfigured)}
      onLockTeamPanel={handleLockTeamPanel}
      onTeamSessionExpired={handleTeamSessionExpired}
      user={user}
      accessToken={token}
      initialFolderUrl={folderUrlInput}
      onActiveFolderChange={handleActiveFolderChange}
      onSignIn={handleLogin}
      isSigningIn={isLoggingIn}
      authNotice={authNotice}
      onDismissAuthNotice={handleDismissNotice}
      onSignOut={handleSignOut}
      onSessionExpired={handleSessionExpired}
    />
  );
}
