export type ReviewStatus = 'new' | 'reviewing' | 'mastered';

export interface Question {
  id: string;
  text: string;
  tags: string[];
  followUps?: string[];
  status: ReviewStatus;
  /** Index into REVIEW_INTERVALS of the last completed review; -1 if never reviewed. */
  intervalIndex: number;
  /** Epoch ms when this question becomes due again; null while new or mastered. */
  nextReviewAt: number | null;
}

export interface RawQuestion {
  id?: string;
  text: string;
  tags?: string[];
  followUps?: string[];
  status?: ReviewStatus;
  intervalIndex?: number;
  nextReviewAt?: number | null;
}
