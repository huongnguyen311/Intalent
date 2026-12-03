import { lazy, type ComponentType } from 'react';

/*
 * Lazy handles for the staff app pages: all of them come from one chunk (staffPages), loaded on the first internal
 * page, so moving between staff pages afterwards never waits again. Under vitest this module is aliased to
 * ./staffPages (see vite.config.ts) so route tests render without a Suspense round trip.
 */
type Pages = typeof import('./staffPages');
let chunk: Promise<Pages> | undefined;
const load = () => (chunk ??= import('./staffPages'));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const page = <K extends keyof Pages>(k: K): Pages[K] => lazy(() => load().then((m) => ({ default: m[k] as ComponentType<any> }))) as unknown as Pages[K];

export const Guard = page('Guard');
export const CompanySettingsPage = page('CompanySettingsPage');
export const AuditLogPage = page('AuditLogPage');
export const MyInterviewsPage = page('MyInterviewsPage');
export const AssistantPage = page('AssistantPage');
export const CampaignDetailPage = page('CampaignDetailPage');
export const CampaignEditorPage = page('CampaignEditorPage');
export const CampaignsPage = page('CampaignsPage');
export const CandidatePoolPage = page('CandidatePoolPage');
export const CandidateProfilePage = page('CandidateProfilePage');
export const PoolInsightsPage = page('PoolInsightsPage');
export const DashboardPage = page('DashboardPage');
export const JobDetailPage = page('JobDetailPage');
export const JobEditorPage = page('JobEditorPage');
export const JobsPage = page('JobsPage');
export const JdDetailPage = page('JdDetailPage');
export const JdEditorPage = page('JdEditorPage');
export const JdListPage = page('JdListPage');
export const JdMatchingPage = page('JdMatchingPage');
export const NotesRoute = page('NotesRoute');
export const PipelinePage = page('PipelinePage');
export const SystemConfigPage = page('SystemConfigPage');
export const TaContributionPage = page('TaContributionPage');
export const TaxonomyPage = page('TaxonomyPage');
export const UltraUploadPage = page('UltraUploadPage');
export const UploadPage = page('UploadPage');
export const UsersPage = page('UsersPage');
