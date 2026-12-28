import type { Repository } from './repository.js';
import type { BranchFile } from './save.js';

export interface PhotoUpload {
  name: string;
  base64: string;
}

export interface PublicationTopic {
  id: string;
  path: string;
  title: string;
  language: string;
  revision?: string;
  blocked?: 'missing' | 'hidden';
}

export interface ThreadSubmission {
  approvedTopics?: PublicationTopic[];
  siteAddress: string;
  path: string;
  body: string;
  changes: Record<string, unknown>;
  revision: string | null;
  newTerms?: unknown;
  photos?: PhotoUpload[];
  // Older clients already include the photo Markdown in body.
  appendPhotos?: boolean;
}

export interface PublicationReceipt {
  path: string;
  url: string;
  fingerprint: string;
  commit?: string;
  refreshRequired?: boolean;
}

export interface MediaReview {
  sourceVersion?: string;
  expiresAt: number;
  path: string;
  fingerprint: string;
  references: string[];
  confirmation: string;
  localOnly: boolean;
}

/** Only trusted content services can construct a write set. Never accept this from a client. */
export interface Publication {
  move?: { from: string; to: string };
  dependencies?: string[];
  files: BranchFile[];
  message: string;
  receipt: PublicationReceipt;
}

export type PreparePublication = (snapshot: Repository) => Promise<Publication>;
