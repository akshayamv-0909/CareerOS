import crypto from 'crypto';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { store } from './store.js';
import type {
  CareerRecord,
  CourseRecord,
  DatasetCategory,
  ImportValidationError,
  ImportValidationReport,
  JobRecord,
  OpportunityRecord,
  ProjectRecord,
  RecordType,
  VerificationStatus,
} from '../../../shared/types.js';

function isValidHttpUrl(val: string): boolean {
  try {
    const u = new URL(val.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidIsoDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return false;
  const d = new Date(val.trim());
  return !Number.isNaN(d.getTime());
}

function parseList(val: unknown): string[] {
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  if (typeof val === 'string') {
    const sep = val.includes('|') ? '|' : ',';
    return val
      .split(sep)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function slugify(val: string): string {
  const clean = val
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  if (clean.length <= 48) return clean;
  const suffix = crypto.createHash('sha256').update(val.toLowerCase()).digest('hex').slice(0, 6);
  return `${clean.slice(0, 41)}-${suffix}`;
}

const httpUrlSchema = z.string().refine(isValidHttpUrl, 'Must be a valid http/https URL');

const verificationSchema = z.enum(['verified', 'unverified', 'sample']).default('unverified');
const recordTypeSchema = z.enum(['verified_live', 'sample_demo']).default('sample_demo');

const careerRowSchema = z.object({
  career_id: z.string().optional(),
  role_name: z.string().min(2),
  description: z.string().min(10),
  industry: z.string().min(2),
  required_skills: z.array(z.string()).min(1),
  recommended_qualifications: z.array(z.string()).default([]),
  difficulty_level: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Intermediate'),
  career_progression: z.array(z.string()).default([]),
  alternative_paths: z.array(z.string()).default([]),
  indian_context_notes: z.string().default(''),
  source: z.string().min(2),
  source_url: httpUrlSchema,
  verification_status: verificationSchema,
  record_type: recordTypeSchema,
});

const courseRowSchema = z.object({
  course_id: z.string().optional(),
  course_name: z.string().min(2),
  provider: z.string().min(2),
  related_skills: z.array(z.string()).min(1),
  difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Beginner'),
  duration: z.string().default('Self-paced'),
  resource_url: httpUrlSchema,
  source: z.string().min(2),
  source_url: httpUrlSchema.optional(),
  verification_status: verificationSchema,
  record_type: recordTypeSchema,
});

const opportunityRowSchema = z.object({
  opportunity_id: z.string().optional(),
  name: z.string().min(3),
  type: z
    .enum([
      'hackathon',
      'buildathon',
      'ideathon',
      'coding_competition',
      'workshop',
      'bootcamp',
      'conference',
      'internship',
      'apprenticeship',
      'scholarship',
      'fellowship',
    ])
    .default('hackathon'),
  domain: z.string().min(2).default('Technology'),
  organisation: z.string().min(2),
  description: z.string().min(5).default('Imported opportunity listing'),
  required_skills: z.array(z.string()).default([]),
  eligibility: z.string().min(2),
  location: z.string().min(2).default('Online'),
  mode: z.enum(['online', 'offline', 'hybrid']).default('online'),
  deadline: z.string().refine(isValidIsoDate, 'Deadline must be YYYY-MM-DD'),
  official_url: httpUrlSchema,
  status: z.enum(['open', 'closed']).default('open'),
  source: z.string().min(2),
  source_url: httpUrlSchema.optional(),
  verification_status: verificationSchema,
  record_type: recordTypeSchema,
});

const projectRowSchema = z.object({
  project_id: z.string().optional(),
  title: z.string().min(3),
  description: z.string().min(10),
  required_skills: z.array(z.string()).min(1),
  technologies: z.array(z.string()).min(1),
  difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Intermediate'),
  objectives: z.array(z.string()).default([]),
  project_steps: z.array(z.string()).min(1),
  folder_structure: z.string().default('src/\nREADME.md'),
  related_careers: z.array(z.string()).default([]),
  source: z.string().min(2),
  source_url: httpUrlSchema,
  verification_status: verificationSchema,
  record_type: recordTypeSchema,
});

const jobRowSchema = z.object({
  job_id: z.string().optional(),
  role: z.string().min(2),
  company: z.string().min(2),
  type: z.enum(['internship', 'full_time']).default('internship'),
  required_skills: z.array(z.string()).min(1),
  eligibility: z.string().min(2),
  experience: z.string().default('0–1 years'),
  location: z.string().min(2),
  mode: z.enum(['online', 'offline', 'hybrid']).default('hybrid'),
  application_url: httpUrlSchema,
  company_overview: z.string().default(''),
  related_careers: z.array(z.string()).default([]),
  source: z.string().min(2),
  source_url: httpUrlSchema.optional(),
  verification_status: verificationSchema,
  record_type: recordTypeSchema,
});

export function parseRawDataset(content: string, format: 'csv' | 'json'): Record<string, unknown>[] {
  if (format === 'json') {
    const parsed = JSON.parse(content);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.records)) return parsed.records;
    throw new Error('JSON must be an array of objects or { "records": [...] }');
  }

  return parse(content, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  }) as Record<string, unknown>[];
}

export async function ingestDataset(
  category: DatasetCategory,
  rawRows: Record<string, unknown>[],
  filename: string
): Promise<ImportValidationReport> {
  const catalog = await store.getCatalog();
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  const existingIds = new Set<string>();
  const existingKeys = new Set<string>();

  if (category === 'careers') {
    for (const c of catalog.careers) {
      existingIds.add(c.career_id.toLowerCase());
      existingKeys.add(c.role_name.trim().toLowerCase());
    }
  } else if (category === 'courses') {
    for (const c of catalog.courses) {
      existingIds.add(c.course_id.toLowerCase());
      existingKeys.add(`${c.course_name.trim().toLowerCase()}::${c.provider.trim().toLowerCase()}`);
    }
  } else if (category === 'opportunities') {
    for (const o of catalog.opportunities) {
      existingIds.add(o.opportunity_id.toLowerCase());
      existingKeys.add(`${o.name.trim().toLowerCase()}::${o.organisation.trim().toLowerCase()}`);
    }
  } else if (category === 'projects') {
    for (const p of catalog.projects) {
      existingIds.add(p.project_id.toLowerCase());
      existingKeys.add(p.title.trim().toLowerCase());
    }
  } else if (category === 'jobs') {
    for (const j of catalog.jobs) {
      existingIds.add(j.job_id.toLowerCase());
      existingKeys.add(`${j.role.trim().toLowerCase()}::${j.company.trim().toLowerCase()}`);
    }
  }

  const validRecords: (CareerRecord | CourseRecord | OpportunityRecord | ProjectRecord | JobRecord)[] = [];
  const errors: ImportValidationError[] = [];
  let duplicates = 0;
  let expiredMarkedClosed = 0;

  rawRows.forEach((raw, idx) => {
    const rowNum = idx + 1;
    try {
      const verification_status = (String(raw.verification_status || 'unverified').trim() ||
        'unverified') as VerificationStatus;
      const record_type = (String(raw.record_type || (verification_status === 'verified' ? 'verified_live' : 'sample_demo')).trim()) as RecordType;

      if (category === 'careers') {
        const parsed = careerRowSchema.parse({
          ...raw,
          required_skills: parseList(raw.required_skills),
          recommended_qualifications: parseList(raw.recommended_qualifications),
          career_progression: parseList(raw.career_progression),
          alternative_paths: parseList(raw.alternative_paths),
          verification_status,
          record_type,
        });
        const id = parsed.career_id?.trim() || slugify(parsed.role_name);
        const natKey = parsed.role_name.trim().toLowerCase();
        if (existingIds.has(id.toLowerCase()) || existingKeys.has(natKey)) {
          duplicates++;
          errors.push({ row: rowNum, reason: `Duplicate career record: "${parsed.role_name}"` });
          return;
        }
        existingIds.add(id.toLowerCase());
        existingKeys.add(natKey);
        validRecords.push({
          ...parsed,
          career_id: id,
          matching_interests: parseList(raw.matching_interests),
          matching_strengths: parseList(raw.matching_strengths),
          matching_subjects: parseList(raw.matching_subjects),
          created_at: now,
          last_updated: now,
        });
      } else if (category === 'courses') {
        const parsed = courseRowSchema.parse({
          ...raw,
          related_skills: parseList(raw.related_skills),
          verification_status,
          record_type,
        });
        const id = parsed.course_id?.trim() || slugify(`${parsed.provider}-${parsed.course_name}`);
        const natKey = `${parsed.course_name.trim().toLowerCase()}::${parsed.provider.trim().toLowerCase()}`;
        if (existingIds.has(id.toLowerCase()) || existingKeys.has(natKey)) {
          duplicates++;
          errors.push({ row: rowNum, reason: `Duplicate course record: "${parsed.course_name}"` });
          return;
        }
        existingIds.add(id.toLowerCase());
        existingKeys.add(natKey);
        validRecords.push({
          ...parsed,
          course_id: id,
          source_url: parsed.source_url || parsed.resource_url,
          created_at: now,
          last_updated: now,
        });
      } else if (category === 'opportunities') {
        const parsed = opportunityRowSchema.parse({
          ...raw,
          required_skills: parseList(raw.required_skills),
          verification_status,
          record_type,
        });
        const id = parsed.opportunity_id?.trim() || slugify(`${parsed.organisation}-${parsed.name}`);
        const natKey = `${parsed.name.trim().toLowerCase()}::${parsed.organisation.trim().toLowerCase()}`;
        if (existingIds.has(id.toLowerCase()) || existingKeys.has(natKey)) {
          duplicates++;
          errors.push({ row: rowNum, reason: `Duplicate opportunity: "${parsed.name}"` });
          return;
        }
        existingIds.add(id.toLowerCase());
        existingKeys.add(natKey);
        const isExpired = parsed.deadline < today;
        if (isExpired) expiredMarkedClosed++;
        validRecords.push({
          ...parsed,
          opportunity_id: id,
          status: isExpired ? 'closed' : parsed.status,
          source_url: parsed.source_url || parsed.official_url,
          created_at: now,
          last_updated: now,
        });
      } else if (category === 'projects') {
        const parsed = projectRowSchema.parse({
          ...raw,
          required_skills: parseList(raw.required_skills),
          technologies: parseList(raw.technologies),
          objectives: parseList(raw.objectives),
          project_steps: parseList(raw.project_steps),
          related_careers: parseList(raw.related_careers),
          verification_status,
          record_type,
        });
        const id = parsed.project_id?.trim() || slugify(parsed.title);
        const natKey = parsed.title.trim().toLowerCase();
        if (existingIds.has(id.toLowerCase()) || existingKeys.has(natKey)) {
          duplicates++;
          errors.push({ row: rowNum, reason: `Duplicate project: "${parsed.title}"` });
          return;
        }
        existingIds.add(id.toLowerCase());
        existingKeys.add(natKey);
        validRecords.push({
          ...parsed,
          project_id: id,
          created_at: now,
          last_updated: now,
        });
      } else if (category === 'jobs') {
        const parsed = jobRowSchema.parse({
          ...raw,
          required_skills: parseList(raw.required_skills),
          related_careers: parseList(raw.related_careers),
          verification_status,
          record_type,
        });
        const id = parsed.job_id?.trim() || slugify(`${parsed.company}-${parsed.role}`);
        const natKey = `${parsed.role.trim().toLowerCase()}::${parsed.company.trim().toLowerCase()}`;
        if (existingIds.has(id.toLowerCase()) || existingKeys.has(natKey)) {
          duplicates++;
          errors.push({ row: rowNum, reason: `Duplicate job listing: "${parsed.role}" at "${parsed.company}"` });
          return;
        }
        existingIds.add(id.toLowerCase());
        existingKeys.add(natKey);
        validRecords.push({
          ...parsed,
          job_id: id,
          source_url: parsed.source_url || parsed.application_url,
          created_at: now,
          last_updated: now,
        });
      }
    } catch (err) {
      if (err instanceof z.ZodError) {
        errors.push({
          row: rowNum,
          reason: err.issues.map((i) => `${i.path.join('.') || 'row'}: ${i.message}`).join('; '),
        });
      } else {
        errors.push({ row: rowNum, reason: err instanceof Error ? err.message : 'Validation failed' });
      }
    }
  });

  const report: ImportValidationReport = {
    import_id: `imp-${crypto.randomUUID().slice(0, 8)}`,
    category,
    filename,
    total_rows: rawRows.length,
    imported: validRecords.length,
    rejected: rawRows.length - validRecords.length - duplicates,
    duplicates,
    expired_marked_closed: expiredMarkedClosed,
    errors,
    imported_at: now,
  };

  if (validRecords.length > 0 || rawRows.length > 0) {
    await store.addCatalogRecords(category, validRecords, report);
  }

  return report;
}
