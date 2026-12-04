import React, { useCallback, useEffect, useState } from 'react';
import { FileUp, Upload } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { Badge, Button, PageHeader, Panel, Select } from '../../components/ui/Primitives';
import { ErrorBanner, LoadingSkeleton, RecordProvenanceBadge } from '../../components/ui/States';
import type {
  CareerRecord,
  CourseRecord,
  DatasetCategory,
  ImportValidationReport,
  JobRecord,
  OpportunityRecord,
  ProjectRecord,
} from '@shared/types';

interface AdminDatasetsResponse {
  catalog: {
    careers: CareerRecord[];
    courses: CourseRecord[];
    opportunities: OpportunityRecord[];
    projects: ProjectRecord[];
    jobs: JobRecord[];
  };
  importLogs: ImportValidationReport[];
}

export function AdminDatasetsPage() {
  const [data, setData] = useState<AdminDatasetsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<DatasetCategory>('opportunities');
  const [uploadCategory, setUploadCategory] = useState<DatasetCategory>('opportunities');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [latestReport, setLatestReport] = useState<ImportValidationReport | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AdminDatasetsResponse>('/api/admin/datasets');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin datasets');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('category', uploadCategory);
      form.append('file', file);
      const res = await apiFetch<{ report: ImportValidationReport }>('/api/admin/import', {
        method: 'POST',
        body: form,
      });
      setLatestReport(res.report);
      setFile(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setUploading(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={4} />;
  if (!data) return <ErrorBanner message={error || 'Unable to load datasets'} onRetry={load} />;

  const activeRows = data.catalog[activeCategory] || [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin · Data Governance"
        title="Dataset Management & CSV/JSON Ingestion"
        description="Upload verified or sample datasets across all five catalog categories with schema validation, duplicate detection, URL/date checks, and automatic expired opportunity handling."
      />

      {error && <ErrorBanner message={error} />}

      {/* Upload Form */}
      <Panel className="space-y-4">
        <div className="flex items-center gap-2">
          <FileUp className="w-4 h-4 text-[#527C70]" />
          <h2 className="text-base font-semibold text-[#172C43]">Import CSV or JSON Dataset</h2>
        </div>

        <form onSubmit={handleUpload} className="grid sm:grid-cols-3 gap-4 items-end">
          <Select
            label="Target Dataset Category"
            value={uploadCategory}
            onChange={(e) => setUploadCategory(e.target.value as DatasetCategory)}
          >
            <option value="careers">Careers & Skills</option>
            <option value="courses">Courses</option>
            <option value="opportunities">Opportunities</option>
            <option value="projects">Projects</option>
            <option value="jobs">Jobs & Internships</option>
          </Select>

          <label className="block space-y-1.5">
            <span className="block text-xs font-medium text-[#172C43]">CSV or JSON File</span>
            <input
              type="file"
              accept=".csv,.json"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-[#263F58] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[#E1E5E2] file:text-xs file:font-medium file:bg-[#F5F6F4] file:text-[#172C43]"
            />
          </label>

          <Button type="submit" variant="secondary" disabled={!file || uploading}>
            <Upload className="w-4 h-4" />
            {uploading ? 'Validating & Importing...' : 'Run Import & Validate'}
          </Button>
        </form>

        {latestReport && (
          <div className="p-4 bg-[#F5F6F4] border border-[#E1E5E2] rounded-md space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-[#172C43]">
                Validation Report: {latestReport.filename} ({latestReport.category})
              </p>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="sage">Imported: {latestReport.imported}</Badge>
                <Badge tone="amber">Duplicates: {latestReport.duplicates}</Badge>
                <Badge tone="danger">Rejected: {latestReport.rejected}</Badge>
                <Badge tone="neutral">Expired Closed: {latestReport.expired_marked_closed}</Badge>
              </div>
            </div>
            {latestReport.errors.length > 0 && (
              <ul className="list-disc pl-4 text-[#991B1B] space-y-0.5">
                {latestReport.errors.map((err, i) => (
                  <li key={i}>
                    Row {err.row}: {err.reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Panel>

      {/* Catalog Browser */}
      <Panel className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#172C43]">Stored Catalog Records</h2>
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Catalog datasets">
            {(['careers', 'courses', 'opportunities', 'projects', 'jobs'] as DatasetCategory[]).map(
              (cat) => (
                <Button
                  key={cat}
                  size="sm"
                  role="tab"
                  aria-selected={activeCategory === cat}
                  variant={activeCategory === cat ? 'primary' : 'outline'}
                  onClick={() => setActiveCategory(cat)}
                >
                  {cat} ({data.catalog[cat].length})
                </Button>
              )
            )}
          </div>
        </div>

        <div className="divide-y divide-[#E1E5E2]">
          {activeRows.map((row: any, idx: number) => {
            const title = row.role_name || row.course_name || row.name || row.title || row.role;
            return (
              <div key={idx} className="py-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-[#172C43]">{title}</p>
                  <div className="flex gap-1.5">
                    {row.status && (
                      <Badge tone={row.status === 'open' ? 'sage' : 'danger'}>
                        {row.status}
                      </Badge>
                    )}
                    <Badge tone="neutral">{row.verification_status}</Badge>
                  </div>
                </div>
                <RecordProvenanceBadge record={row} />
              </div>
            );
          })}
        </div>
      </Panel>

      {/* Recent Import Logs */}
      {data.importLogs.length > 0 && (
        <Panel className="space-y-3">
          <h2 className="text-base font-semibold text-[#172C43]">Recent Ingestion Audit Logs</h2>
          <div className="divide-y divide-[#E1E5E2] text-xs">
            {data.importLogs.map((log) => (
              <div key={log.import_id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>{log.filename}</strong> ({log.category}) — Imported {log.imported}/
                  {log.total_rows}, Duplicates {log.duplicates}, Rejected {log.rejected}
                </span>
                <span className="text-[#7A8C9E]">
                  {new Date(log.imported_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}
