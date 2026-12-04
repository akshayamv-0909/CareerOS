import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatFirebaseAuthError, isClientFirebaseConfigured } from '../../config/firebase';
import { Badge, Button, Input, Panel } from '../../components/ui/Primitives';
import { ErrorBanner } from '../../components/ui/States';

export function RegisterPage() {
  const navigate = useNavigate();
  const { user, loading, authError, clearAuthError, registerWithEmail, enterDemoMode, status } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const serverMismatch = Boolean(isClientFirebaseConfigured && status && !status.firebaseConfigured);

  useEffect(() => {
    if (!loading && user) {
      navigate('/app/overview', { replace: true });
    }
  }, [loading, user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await registerWithEmail(email, password, displayName);
      navigate('/app/overview');
    } catch (err) {
      setError(formatFirebaseAuthError(err, 'Registration failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async () => {
    setError(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await enterDemoMode('populated');
      navigate('/app/overview');
    } catch (err) {
      setError(formatFirebaseAuthError(err, 'Unable to enter demo workspace'));
    } finally {
      setSubmitting(false);
    }
  };

  const visibleError = error || authError;

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <Panel className="space-y-5">
        <div>
          <Badge tone={isClientFirebaseConfigured && !serverMismatch ? 'sage' : 'amber'}>
            {isClientFirebaseConfigured
              ? serverMismatch
                ? 'Firebase Web SDK · Server Admin Pending'
                : 'Firebase Account'
              : 'Local Demo Account'}
          </Badge>
          <h1 className="text-xl font-semibold text-[#172C43] mt-2">Create Student Account</h1>
          <p className="text-sm text-[#3E5266] mt-1">
            Start with a clean profile and complete the guided career assessment.
          </p>
        </div>

        {serverMismatch && (
          <div
            role="status"
            className="p-3 rounded-md bg-[#FEF7E6] border border-[#E8C987] text-xs text-[#6E4000] leading-relaxed"
          >
            <strong>Backend Firebase Admin not configured:</strong> Client Firebase Web SDK is active,
            but server environment variables (<code>FIREBASE_PROJECT_ID</code>,{' '}
            <code>FIREBASE_CLIENT_EMAIL</code>, <code>FIREBASE_PRIVATE_KEY</code>) are missing. You can
            explore immediately with the Demo Workspace below until server credentials are added.
          </div>
        )}

        {visibleError && <ErrorBanner message={visibleError} />}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Full name"
            type="text"
            required
            placeholder="e.g. Rahul Verma"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <Input
            label="Email address"
            type="email"
            required
            placeholder="you@college.edu.in"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Input
            label="Password (min 6 characters)"
            type="password"
            minLength={6}
            required
            placeholder="Create a password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" variant="secondary" className="w-full" disabled={submitting}>
            {submitting ? 'Creating account...' : 'Create Account & Continue'}
          </Button>
        </form>

        <div className="pt-3 border-t border-[#E1E5E2] space-y-2.5">
          <Button
            type="button"
            variant="outline"
            className="w-full justify-between"
            onClick={handleDemo}
            disabled={submitting}
          >
            <span>Explore Populated Demo Workspace</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
          <p className="text-xs text-[#4A6075]">
            Already registered?{' '}
            <Link to="/login" className="font-medium text-[#527C70] hover:underline">
              Sign in here
            </Link>
          </p>
        </div>
      </Panel>
    </div>
  );
}
