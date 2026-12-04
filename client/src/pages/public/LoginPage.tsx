import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Compass, UserCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatFirebaseAuthError, isClientFirebaseConfigured } from '../../config/firebase';
import { Badge, Button, Input, Panel } from '../../components/ui/Primitives';
import { ErrorBanner } from '../../components/ui/States';

export function LoginPage() {
  const navigate = useNavigate();
  const { user, loading, authError, clearAuthError, loginWithEmail, loginWithGoogle, enterDemoMode, status } = useAuth();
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
      await loginWithEmail(email, password);
      navigate('/app/overview');
    } catch (err) {
      setError(formatFirebaseAuthError(err, 'Unable to sign in'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async (variant: 'populated' | 'fresh') => {
    setError(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await enterDemoMode(variant);
      navigate('/app/overview');
    } catch (err) {
      setError(formatFirebaseAuthError(err, 'Unable to enter demo workspace'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await loginWithGoogle();
      navigate('/app/overview');
    } catch (err) {
      setError(formatFirebaseAuthError(err, 'Google sign-in failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const visibleError = error || authError;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 grid md:grid-cols-12 gap-6 items-start">
      <Panel className="md:col-span-7 space-y-5">
        <div>
          <Badge tone={isClientFirebaseConfigured && !serverMismatch ? 'sage' : 'amber'}>
            {isClientFirebaseConfigured
              ? serverMismatch
                ? 'Firebase Web SDK · Server Admin Pending'
                : 'Firebase Authentication'
              : 'Local Demo Authentication'}
          </Badge>
          <h1 className="text-xl font-semibold text-[#172C43] mt-2">Sign In to CareerOS</h1>
          <p className="text-sm text-[#3E5266] mt-1">
            Access your saved career assessment, roadmap milestones, and learning plan.
          </p>
        </div>

        {serverMismatch && (
          <div
            role="status"
            className="p-3 rounded-md bg-[#FEF7E6] border border-[#E8C987] text-xs text-[#6E4000] leading-relaxed"
          >
            <strong>Backend Firebase Admin not configured:</strong> Client Firebase Web SDK is active,
            but server environment variables (<code>FIREBASE_PROJECT_ID</code>,{' '}
            <code>FIREBASE_CLIENT_EMAIL</code>, <code>FIREBASE_PRIVATE_KEY</code>) are missing. Use
            the Demo Student workspace on the right until server credentials are added.
          </div>
        )}

        {visibleError && <ErrorBanner message={visibleError} />}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Email address"
            type="email"
            required
            placeholder="you@college.edu.in"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Input
            label="Password"
            type="password"
            required
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign In'}
          </Button>
        </form>

        {isClientFirebaseConfigured && (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={handleGoogle}
            disabled={submitting}
          >
            Continue with Google
          </Button>
        )}

        <p className="text-xs text-[#4A6075] pt-2 border-t border-[#E1E5E2]">
          New student?{' '}
          <Link to="/register" className="font-medium text-[#527C70] hover:underline">
            Create an account
          </Link>
        </p>
      </Panel>

      <Panel className="md:col-span-5 bg-[#F5F6F4] space-y-4">
        <div className="flex items-center gap-2 text-[#172C43]">
          <Compass className="w-5 h-5 text-[#527C70]" />
          <h2 className="text-base font-semibold">Explore Without Signing Up</h2>
        </div>
        <p className="text-xs text-[#4A6075] leading-relaxed">
          Preview CareerOS immediately using a clearly labelled demo workspace. Sample records are
          transparently marked and never presented as live external data.
        </p>

        <div className="space-y-2.5 pt-1">
          <Button
            type="button"
            variant="secondary"
            className="w-full justify-between"
            onClick={() => handleDemo('populated')}
            disabled={submitting}
          >
            <span className="flex items-center gap-2">
              <UserCheck className="w-4 h-4" />
              Demo Student (Ananya, 3rd Yr)
            </span>
            <ArrowRight className="w-4 h-4" />
          </Button>
          <p className="text-[11px] text-[#4A6075]">
            Pre-populated with a completed assessment, AI/ML roadmap, courses, projects, saved
            opportunities, and sample job applications.
          </p>

          <Button
            type="button"
            variant="outline"
            className="w-full justify-between mt-2"
            onClick={() => handleDemo('fresh')}
            disabled={submitting}
          >
            <span>Try Blank Onboarding State</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      </Panel>
    </div>
  );
}
