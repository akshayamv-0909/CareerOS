export interface CspOptions {
  firebaseProjectId?: string;
  isFirebaseAuthProxyRoute?: boolean;
  includeUpgradeInsecureRequests?: boolean;
}

/**
 * Builds a strict Content-Security-Policy header tailored for CareerOS.
 * - Restricts default-src, inline JS/CSS, object embeds, base-uri, form-action, and framing.
 * - Allows only explicitly required Firebase Auth, Google OAuth, and Google Fonts origins.
 */
export function buildContentSecurityPolicy(options: CspOptions = {}): string {
  const projectId = (options.firebaseProjectId || '').trim();
  const hasValidProjectId = /^[a-z0-9-]+$/i.test(projectId);
  const firebaseHostingOrigins = hasValidProjectId
    ? [`https://${projectId}.firebaseapp.com`, `https://${projectId}.web.app`]
    : [];

  const isProxyRoute = Boolean(options.isFirebaseAuthProxyRoute);

  const scriptSrc = [
    "'self'",
    ...(isProxyRoute ? ["'nonce-firebase-auth-helper'"] : []),
    'https://apis.google.com',
    'https://www.gstatic.com',
  ];

  const styleSrc = ["'self'", 'https://fonts.googleapis.com'];

  const connectSrc = [
    "'self'",
    'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com',
    'https://www.googleapis.com',
    'https://apis.google.com',
    'https://accounts.google.com',
    ...firebaseHostingOrigins,
  ];

  const frameSrc = [
    "'self'",
    'https://accounts.google.com',
    'https://apis.google.com',
    ...firebaseHostingOrigins,
  ];

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc.join(' ')}`,
    `style-src ${styleSrc.join(' ')}`,
    `connect-src ${connectSrc.join(' ')}`,
    "img-src 'self' data: https://lh3.googleusercontent.com",
    "font-src 'self' https://fonts.gstatic.com",
    `frame-src ${frameSrc.join(' ')}`,
    `frame-ancestors ${isProxyRoute ? "'self'" : "'none'"}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];

  if (options.includeUpgradeInsecureRequests) {
    directives.push('upgrade-insecure-requests');
  }

  return directives.join('; ');
}
