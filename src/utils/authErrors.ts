export interface FormattedAuthNotice {
  message: string;
  code?: string;
  showOpenInNewTabHint: boolean;
}

export function formatAuthError(
  err: unknown,
  currentHostname = typeof window !== 'undefined' ? window.location.hostname : ''
): FormattedAuthNotice {
  const errorObj = err as { code?: string; message?: string } | null;
  const code = errorObj?.code || '';
  const rawMessage = errorObj?.message || '';

  if (code === 'auth/popup-blocked') {
    return {
      code,
      message:
        'Your browser blocked the Google sign-in pop-up inside the preview frame. Allow pop-ups in your address bar, or open this app in a new tab to sign in.',
      showOpenInNewTabHint: true,
    };
  }

  if (code === 'auth/popup-closed-by-user') {
    return {
      code,
      message:
        'The Google sign-in pop-up was closed before finishing. If your browser or an extension closed it automatically, try opening the app in a new tab.',
      showOpenInNewTabHint: true,
    };
  }

  if (code === 'auth/cancelled-popup-request') {
    return {
      code,
      message:
        'A sign-in window was already open or cancelled. Click "Sign in with Google" once to try again.',
      showOpenInNewTabHint: false,
    };
  }

  if (code === 'auth/unauthorized-domain') {
    return {
      code,
      message: `This domain (${currentHostname || 'current host'}) is not authorized in Firebase Authentication. Open the app using its hosted Cloud Run preview URL, or add "${currentHostname}" to Firebase Authorized Domains.`,
      showOpenInNewTabHint: false,
    };
  }

  if (code === 'auth/operation-not-allowed') {
    return {
      code,
      message:
        'Google sign-in is not enabled in Firebase Authentication for this project yet. Enable the Google provider in Firebase Console.',
      showOpenInNewTabHint: false,
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      code,
      message:
        'Network error while contacting Google sign-in. Check your internet connection or disable strict tracking blockers and retry.',
      showOpenInNewTabHint: false,
    };
  }

  return {
    code: code || undefined,
    message: rawMessage
      ? `Google sign-in failed${code ? ` (${code})` : ''}: ${rawMessage}`
      : 'Google sign-in could not be completed. Try allowing pop-ups or opening the app in a new tab.',
    showOpenInNewTabHint: true,
  };
}
