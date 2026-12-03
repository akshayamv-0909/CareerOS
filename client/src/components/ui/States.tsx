import React from 'react';
import { AlertCircle, CheckCircle2, ExternalLink, Info, ShieldAlert } from 'lucide-react';
import { Badge, Button, Panel } from './Primitives';
import type { ProvenanceMetadata, ServiceStatus } from '@shared/types';

export function LoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-16 bg-white border border-[#E1E5E2] rounded-md p-4">
          <div className="h-3 w-1/3 bg-[#E1E5E2] rounded mb-2" />
          <div className="h-2.5 w-2/3 bg-[#F5F6F4] rounded" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <Panel className="text-center py-10 px-6">
      {icon && (
        <div
          aria-hidden="true"
          className="mx-auto mb-3 w-10 h-10 rounded-md bg-[#F5F6F4] border border-[#E1E5E2] flex items-center justify-center text-[#3E6358]"
        >
          {icon}
        </div>
      )}
      <h2 className="text-base font-semibold text-[#172C43]">{title}</h2>
      <p className="mt-1.5 text-sm text-[#3E5266] max-w-md mx-auto leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <div className="mt-5">
          <Button variant="secondary" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </Panel>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-md text-sm text-[#991B1B]"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export function ServiceStatusNotice({ status }: { status: ServiceStatus | null }) {
  if (!status) return null;
  if (status.firebaseConfigured && status.geminiConfigured) return null;

  const missing: string[] = [];
  if (!status.firebaseConfigured) missing.push('Firebase Firestore/Auth');
  if (!status.geminiConfigured) missing.push('Gemini API');

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#FEF7E6] border-b border-[#E8C987] text-xs text-[#6E4000]"
    >
      <div className="flex items-center gap-2">
        <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>
          <strong>Demo Mode Active:</strong> {missing.join(' & ')} not configured in{' '}
          <code className="font-mono bg-white/80 px-1 rounded">.env</code>. Using local demo
          persistence and transparent deterministic fallbacks (never misrepresented as live AI/DB).
        </span>
      </div>
    </div>
  );
}

export function RecordProvenanceBadge({ record }: { record: ProvenanceMetadata }) {
  const isVerified =
    record.record_type === 'verified_live' && record.verification_status === 'verified';

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-[#3E5266]">
      {isVerified ? (
        <Badge tone="sage">
          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
          Verified Record
        </Badge>
      ) : (
        <Badge tone="amber">
          <ShieldAlert className="w-3 h-3" aria-hidden="true" />
          Sample Demo Record
        </Badge>
      )}
      <a
        href={record.source_url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 text-[#172C43] hover:text-[#3E6358] underline underline-offset-2"
      >
        Source: {record.source}
        <ExternalLink className="w-3 h-3" aria-hidden="true" />
      </a>
      <span className="text-[#526577]">
        Updated {new Date(record.last_updated).toLocaleDateString()}
      </span>
    </div>
  );
}
