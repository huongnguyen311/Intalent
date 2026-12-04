import type { StoreApi } from 'zustand';
import type {
  Application,
  Campaign,
  CampaignInput,
  CampaignPatch,
  CampaignStatus,
  Candidate,
  CandidateInput,
  CandidatePatch,
  DemoState,
  Jd,
  JdInput,
  JdPatch,
  Job,
  JobInput,
  JobPatch,
  Note,
  NoteInput,
  ApplicationAnswer,
  Interview,
  InterviewInput,
  OfferInput,
  Prompt,
  Scorecard,
  SelfServicePatch,
  SuggestField,
  CvVersion,
  SentEmail,
  UploadBatch,
  Stage,
  TaxonomyItem,
  User,
  Via,
  AiEvaluation,
  RejectCode,
} from '../../domain/types';
import type { Role } from '../../domain/users';

export type UpdateCandidateResult =
  | { ok: true; candidate: Candidate }
  | { ok: false; reason: 'not_found' }
  | { ok: false; reason: 'duplicate'; conflictId: string };

export type DeleteJdResult = { ok: true } | { ok: false; reason: 'not_found' } | { ok: false; reason: 'in_use'; jobs: number };

export type TaxonomyResult =
  | { ok: true; item: TaxonomyItem }
  | { ok: false; reason: 'empty' | 'duplicate' | 'not_found' };
export type UserResult =
  | { ok: true; user: User }
  | { ok: false; reason: 'invalid' | 'duplicate' | 'not_found' | 'protected' | 'forbidden' | 'last_admin' };

export type TransferResult = { ok: true } | { ok: false; reason: 'not_found' | 'same_owner' | 'not_assignable' };

export interface DemoActions {
  upsertCandidate(
    input: CandidateInput,
    ctx: { source: string; by: string },
  ): { candidate: Candidate; created: boolean };
  /**
   * `by` stamps updatedBy/updatedAt (omit for system writes such as parse bookkeeping). A user edit is audited:
   * the "do not hire" flag as candidate_dnh_changed, other changed fields as candidate_updated (`audit: false` when the caller logs its own event).
   */
  updateCandidate(id: string, patch: CandidatePatch, by?: string, opts?: { audit?: boolean }): UpdateCandidateResult;
  /** PRD AC-12: erases PII (contact, CV, files, emails), withdraws consents, logs an audit event. False if unknown or already done. */
  anonymizeCandidate(id: string, by: string): boolean;
  /** A Recruiter opening contact data outside their own jobs: logged as pii_revealed (which also keeps it visible). */
  revealContact(id: string, by: string): boolean;
  /** Logs a CSV export that included email and phone. */
  logContactExport(count: number, by: string): void;
  /** Records an uploaded CV the parser could not read (feeds the "Parse error" column of CV by TA). */
  logParseFailure(fileName: string, by: string): void;
  /** Logs a JD Matching CSV export (matching_exported). */
  logMatchingExport(jdId: string | undefined, count: number, by: string): void;
  addToPipeline(
    candidateId: string,
    jobId: string,
    ctx: { via: Via; source: string; campaignId?: string; by: string },
  ): { ok: true; application: Application } | { ok: false; reason: 'duplicate'; stage: Stage }
    | { ok: false; reason: 'job_not_open' };
  /** Moving out of `rejected` clears the rejection reason. */
  /** Rejected needs a reason or `opts.code`. `opts.ruleId` marks a move made by a pipeline automation. */
  /**
   * Moving to Rejected / Withdrawn cancels the card's upcoming scheduled rounds (status cancelled, one audit entry each)
   * unless `opts.cancelUpcoming` is false (the reject dialog's "Cancel N upcoming interviews" box left unticked).
   */
  moveStage(appId: string, to: Stage, by: string, reason?: string, note?: string, opts?: { code?: RejectCode; ruleId?: string; cancelUpcoming?: boolean }): boolean;
  /** Appends a new AI evaluation version and clears `aiPending`, then runs the job's automation rules (none = the card stays). Undefined for unknown or handed-off applications. */
  runAiEvaluation(appId: string, by: string, opts?: { rules?: boolean }): AiEvaluation | undefined;
  /** Re-scores every in-process application of the open jobs using this JD; never runs the rules. Returns how many were scored. */
  rescoreJd(jdId: string, by: string): number;
  /** HR agrees with a rule's rejection: the "waiting for HR" mark goes (a rejection email may follow). */
  confirmAutoReject(appId: string, by: string): boolean;
  /** HR disagrees with a rule's rejection: the card goes back to the column it was rejected from. */
  undoAutoReject(appId: string, by: string): boolean;
  /** The recruiter decided not to email a candidate a Hiring Manager rejected. */
  dismissRejectEmail(appId: string, by: string): boolean;
  /** Records a profile as part of an upload run (created or merged by it), creating the run on first use. */
  tagUploadBatch(batch: UploadBatch, candidateId: string): boolean;
  /** Applies the job's matching automation rules (chained, at most a few hops); returns how many moves were made. */
  runAutomations(appId: string): number;
  /** Refuses blank text and unknown applications. */
  addComment(appId: string, text: string, by: string): boolean;
  /** Integer 1-5; a reviewer rating again replaces their earlier score. */
  rateApplication(appId: string, by: string, stars: number): boolean;
  /** Public apply: dedupes the candidate, then adds to the job's pipeline, credited to the job's campaign while that campaign is active. */
  applyFromCareers(
    input: CandidateInput,
    jobId: string,
    answers?: ApplicationAnswer[],
  ): { ok: true; application: Application; created: boolean } | { ok: false; reason: 'unavailable' } | { ok: false; reason: 'duplicate'; stage: Stage };
  addNote(input: NoteInput, by: string): Note;
  convertNote(noteId: string, by: string): { candidate: Candidate; created: boolean };
  createJd(input: JdInput): Jd;
  updateJd(id: string, patch: JdPatch): boolean;
  setJdStatus(id: string, status: 'Published' | 'Draft'): boolean;
  /** Refuses while a job still points at the JD. */
  deleteJd(id: string): DeleteJdResult;
  /** `status: 'open'` makes the job public on the careers site and stamps `openedAt` = now; drafts / pending jobs get no open date. */
  createJob(input: JobInput): Job;
  updateJob(id: string, patch: JobPatch): boolean;
  /** Saves the workspace default pipeline (new jobs start from it) and logs settings_updated. */
  setDefaultPipeline(setup: import('../../domain/defaultPipeline').PipelineSetup): void;
  /** Writes a pipeline setup onto each listed job and clears its customized marker (unknown ids are skipped); returns how many jobs changed. */
  applyPipelineSetup(jobIds: string[], setup: import('../../domain/defaultPipeline').PipelineSetup): number;
  /** Re-opening a draft or closed job restarts its days-open clock. */
  setJobStatus(id: string, status: Job['status']): boolean;
  /**
   * Closes an open / on-hold job: everyone still in its process moves to Rejected with `code` (their upcoming rounds
   * are cancelled), except candidates holding a sent offer, who stay for HR. Null when the job cannot be closed.
   */
  closeJob(id: string, by: string, code: RejectCode): { rejected: string[]; keptOffers: string[]; cancelledRounds: number } | null;
  /** "Later" on the headcount-reached banner, for this hired count. */
  dismissFilledBanner(id: string, hired: number): boolean;
  /** Draft -> pending_approval; the request is stamped with the signed-in user. */
  requestJobApproval(id: string): boolean;
  /** pending_approval -> open (published). */
  approveJob(id: string): boolean;
  /** pending_approval -> draft with the reason kept on the job; a blank reason is refused. */
  rejectJob(id: string, reason: string): boolean;
  /** Draft, or launched (scheduled before its start, else active); sets the code. `id` keeps the id the editor generated. */
  createCampaign(input: CampaignInput, opts: { launch: boolean; id?: string }): Campaign;
  /** Completed / cancelled campaigns are read-only (false). */
  updateCampaign(id: string, patch: CampaignPatch): boolean;
  /** draft -> scheduled / active; refused once the end date has passed. */
  launchCampaign(id: string): boolean;
  /** Only the lifecycle moves: active <-> paused, active/paused -> completed, anything not finished -> cancelled. */
  setCampaignStatus(id: string, status: CampaignStatus): boolean;
  /** Answers `text` with a ranked candidate search; starts a new conversation when `sessionId` is null. Returns the session id. */
  sendChat(sessionId: string | null, text: string): string;
  deleteChat(sessionId: string): void;
  addTaxonomy(kind: TaxonomyItem['kind'], label: string): TaxonomyResult;
  /** Also rewrites the label on every candidate using it. */
  renameTaxonomy(id: string, label: string): TaxonomyResult;
  setTaxonomyActive(id: string, active: boolean): boolean;
  /** New users start Invited (PRD 3.1): they become Active when they accept, i.e. first sign in. Refuses roles the signed-in user cannot manage ('forbidden'). */
  addUser(input: { name: string; email: string; role: Role }): UserResult;
  /** Invited -> Active, logged as user_joined. */
  acceptInvitation(id: string, patch?: { name?: string; passwordHash?: string }): UserResult;
  /** Stores a new (demo-hashed) password and logs it. */
  setUserPassword(id: string, passwordHash: string): UserResult;
  /** Saves the workspace profile and logs settings_updated. */
  updateCompany(patch: Partial<import('../../domain/company').CompanySettings>): void;
  updateUser(id: string, patch: { name: string; email: string }): UserResult;
  /**
   * The demo user cannot leave Super Admin or be deactivated ('protected'); nor can the last active Super Admin
   * ('last_admin'). The signed-in user must manage both the old and the new role ('forbidden', see manageableRoles).
   */
  setUserRole(id: string, role: Role): UserResult;
  setUserActive(id: string, active: boolean): UserResult;
  /** Saved only; prompts and email templates are never executed. */
  updatePrompt(id: string, patch: Partial<Pick<Prompt, 'description' | 'text' | 'subject' | 'subjectVi' | 'textVi'>>): boolean;
  /** Moves a CV to another TA and logs an owner_transferred activity; refuses unknown candidates, no-ops and targets that are inactive or Candidate-role. */
  transferOwner(candidateId: string, toUserId: string, by: string): TransferResult;
  /** Simulated send: logs the email; null when the candidate has no email or subject/body is blank. */
  sendEmail(
    input: { candidateId: string; applicationId?: string; templateId?: string; interviewId?: string; auto?: boolean; subject: string; body: string },
    by: string,
  ): SentEmail | null;
  /** Needs a round name, a time and at least one interviewer; moves New/Screening cards to Interview unless `advance` is false. */
  scheduleInterview(appId: string, input: InterviewInput, by: string, opts?: { advance?: boolean }): Interview | null;
  cancelInterview(appId: string, interviewId: string, by: string): boolean;
  /** Moves a scheduled round (time, place, panel, round); keeps the old time on `rescheduledFrom` and logs old → new. */
  rescheduleInterview(appId: string, interviewId: string, input: InterviewInput, by: string): Interview | null;
  /** Records Đạt / Không đạt on a round that is done or has a scorecard (see canSetRoundResult); logged as round_result. */
  setRoundResult(appId: string, interviewId: string, outcome: 'pass' | 'fail', by: string, note?: string): boolean;
  /**
   * Changes (or, with `outcome` undefined, clears) a recorded result; a reason is required and only the recorder or a
   * Lead / Super Admin may (see canChangeRoundResult). Keeps the change on `resultHistory` and logs round_result_changed.
   * Never moves the card or sends email.
   */
  changeRoundResult(appId: string, interviewId: string, outcome: 'pass' | 'fail' | undefined, by: string, reason: string): boolean;
  /** One scorecard per interviewer per round (a resubmit replaces it); marks the round done. */
  submitScorecard(appId: string, interviewId: string, input: Pick<Scorecard, 'scores' | 'recommendation' | 'note' | 'criteria' | 'notAssessed'>, by: string): boolean;
  /** Creates or edits the offer as a draft; moves earlier cards to Offer. Refused once accepted. */
  saveOffer(appId: string, input: OfferInput, by: string): boolean;
  markOfferSent(appId: string, by: string): boolean;
  /** Only a sent offer can be answered; declining needs a reason; accepting moves the card to Hired. */
  respondOffer(appId: string, accepted: boolean, by: string, reason?: string): boolean;
  /**
   * The (simulated) mail server's clock: records every panel reminder now due (24 hours before a round; 24 hours after
   * it to members without a scorecard), each once. Returns how many were sent. `now` defaults to the store clock.
   */
  sendDueReminders(now?: string): number;
  /** Hired with an accepted offer only; afterwards the application is read-only. */
  handOff(appId: string, by: string): boolean;
  /** Takes a hire back from the hand-off (they backed out, or it was sent by mistake); the reason is required and logged. */
  revokeHandoff(appId: string, by: string, reason: string): boolean;
  /** Candidate login by email: returns the linked Candidate account, creating it on first sign-in; null when no profile has that email. */
  candidateSignIn(email: string): User | null;
  /** Contact fields and "Open to work" take effect at once (same duplicate rules as HR edits). */
  selfUpdate(candidateId: string, patch: SelfServicePatch, by: string): UpdateCandidateResult | { ok: false; reason: 'no_contact' };
  uploadCvVersion(candidateId: string, fileName: string, by: string): CvVersion | null;
  /** Proposes a value for an HR-standardised field (one pending proposal per field; proposing the current value withdraws it). */
  suggestChange(candidateId: string, field: SuggestField, value: string | string[]): boolean;
  /** Approving applies the proposed value; either way the proposal is removed and logged. */
  reviewSuggestion(candidateId: string, suggestionId: string, approve: boolean, by: string): boolean;
  resetDemo(): void;
}

export type DemoStore = DemoState & DemoActions;

export interface Env {
  now: () => string;
  id: (prefix: string) => string;
}

export type Set = StoreApi<DemoStore>['setState'];
export type Get = StoreApi<DemoStore>['getState'];
