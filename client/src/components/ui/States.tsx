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

export function ServiceStatusNotice({
  status,
  compact = false,
}: {
  status: ServiceStatus | null;
  compact?: boolean;
}) {
  if (!status) return null;
  const aiConfigured = status.llmConfigured ?? status.geminiConfigured;
  const aiOperational = status.llmOperational ?? status.geminiOperational;
  const aiError = status.llmError ?? status.geminiError;
  const providerLabel =
    status.llmProvider === 'openai'
      ? 'OpenAI'
      : status.llmProvider === 'compatible'
      ? 'LLM'
      : 'Gemini';

  if (status.firebaseConfigured && aiConfigured && aiOperational !== false) {
    return null;
  }

  if (status.firebaseConfigured && aiConfigured && aiOperational === false) {
    return (
      <div
        role="status"
        className={
          compact
            ? 'flex flex-col gap-1 pt-1.5 border-t border-[#E1E5E2] text-[11px] text-[#3E5266]'
            : 'flex flex-wrap items-center gap-2 text-xs text-[#3E5266]'
        }
      >
        <Badge tone="amber" className="self-start">
          <Info className="w-3 h-3" aria-hidden="true" />
          {providerLabel} Fallback
        </Badge>
        <span className="leading-snug">
          {providerLabel} API key is configured, but live verification failed (
          {aiError || 'deterministic fallback router active'}).
        </span>
      </div>
    );
  }

  const missing: string[] = [];
  if (!status.firebaseConfigured) missing.push('Firebase Firestore/Auth');
  if (!aiConfigured) missing.push(`${providerLabel} API`);

  return (
    <div
      role="status"
      className={
        compact
          ? 'flex flex-col gap-1 pt-1.5 border-t border-[#E1E5E2] text-[11px] text-[#3E5266]'
          : 'flex flex-wrap items-center gap-2 text-xs text-[#3E5266]'
      }
    >
      <Badge tone="amber" className="self-start">
        <Info className="w-3 h-3" aria-hidden="true" />
        Demo Mode
      </Badge>
      <span className="leading-snug">
        {missing.join(' & ')} live integrations not configured — using local demo persistence and
        deterministic fallbacks.
      </span>
    </div>
  );
}

export function RecordProvenanceBadge({ record }: { record: ProvenanceMetadata }) {
  const isVerified =
    record.record_type === 'verified_live' && record.verification_status === 'verified';
  const isUnverified = record.verification_status === 'unverified';

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-[#3E5266]">
      {isVerified ? (
        <Badge tone="sage">
          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
          Verified Record
        </Badge>
      ) : isUnverified ? (
        <Badge tone="amber">
          <ShieldAlert className="w-3 h-3" aria-hidden="true" />
          Unverified Listing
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
      {record.verified_at ? (
        <span className="text-[#526577]">Verified {record.verified_at}</span>
      ) : (
        <span className="text-[#526577]">
          Updated {new Date(record.last_updated).toLocaleDateString()}
        </span>
      )}
    </div>
  );
}
