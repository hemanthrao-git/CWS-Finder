export type AssetType = 'photo' | 'video' | 'document';
export type DateSource = 'exif' | 'upload_date';
export type RightsStatus = 'cleared' | 'restricted' | 'unknown';

export interface SpeciesTag {
  tag: string;
  confidence: number;
  verified: boolean;
}

export interface VideoKeyframe {
  timestamp: string;
  label: string;
  image_url: string;
  detected_tags: string[];
}

export interface Asset {
  id: string;
  drive_file_id: string;
  drive_link: string;
  original_name: string;
  new_name: string;
  type: AssetType;
  thumbnail_url: string;
  keyframes?: VideoKeyframe[];
  date_taken: string;
  date_source: DateSource;
  photographer: string;
  camera_model?: string;
  place: string;
  gps: string;
  programme: string;
  species_tags: SpeciesTag[];
  other_tags: string[];
  event: string;
  usage_rights: string;
  rights_status: RightsStatus;
  description: string;
  extracted_text?: string;
  doc_version?: string;
  doc_date?: string;
  doc_approved: boolean;
  approved_by?: string;
  approved_date?: string;
  indexed_at: string;
  needs_review: boolean;
  review_reasons: string[];
  file_hash: string;
}

export interface FactCitation {
  asset_id: string;
  source_name: string;
  doc_version: string;
  doc_date: string;
  approved_by: string;
  drive_link: string;
  excerpt: string;
}

export interface FactConflict {
  has_conflict: boolean;
  summary: string;
  versions: {
    source_name: string;
    doc_version: string;
    doc_date: string;
    claim: string;
  }[];
}

export interface FactAnswerResponse {
  known: boolean;
  answer: string;
  citations: FactCitation[];
  conflict?: FactConflict;
  searched_approved_count: number;
  review?: FactReview;
  fingerprint?: string;
  external_ready?: boolean;
}

export interface FactReview {
  fingerprint: string;
  question: string;
  answer: string;
  citation: FactCitation;
  decision: 'approved' | 'rejected';
  reviewer_id: string;
  reviewed_at: string;
  valid_until: string;
  demo: boolean;
}

export interface FactReport {
  id: string;
  query: string;
  answer: string;
  source_names: string[];
  reported_by: string;
  reason: string;
  status: 'open' | 'resolved';
  created_at: string;
}
