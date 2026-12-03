/*
 * The internal staff app (everything behind sign-in). routes.tsx loads this module lazily, so the public careers site
 * and the candidate portal do not download the whole staff app. Tests map `./staffLazy` straight to this module
 * (vite.config.ts), so routes render synchronously there.
 */
export { Guard } from './components/Guard';
export { CompanySettingsPage } from './features/settings/CompanySettingsPage';
export { AuditLogPage } from './features/audit/AuditLogPage';
export { MyInterviewsPage } from './features/interviews/MyInterviewsPage';
export { AssistantPage } from './features/assistant/AssistantPage';
export { CampaignDetailPage } from './features/campaigns/CampaignDetailPage';
export { CampaignEditorPage } from './features/campaigns/CampaignEditorPage';
export { CampaignsPage } from './features/campaigns/CampaignsPage';
export { CandidatePoolPage } from './features/candidates/CandidatePoolPage';
export { CandidateProfilePage } from './features/candidates/CandidateProfilePage';
export { PoolInsightsPage } from './features/candidates/PoolInsights';
export { DashboardPage } from './features/dashboard/DashboardPage';
export { JobDetailPage } from './features/jobs/JobDetailPage';
export { JobEditorPage } from './features/jobs/JobEditorPage';
export { JobsPage } from './features/jobs/JobsPage';
export { JdDetailPage } from './features/jds/JdDetailPage';
export { JdEditorPage } from './features/jds/JdEditorPage';
export { JdListPage } from './features/jds/JdListPage';
export { JdMatchingPage } from './features/matching/JdMatchingPage';
export { NotesRoute } from './features/notes/NotesRoute';
export { PipelinePage } from './features/pipeline/PipelinePage';
export { SystemConfigPage } from './features/system-config/SystemConfigPage';
export { TaContributionPage } from './features/ta-contribution/TaContributionPage';
export { TaxonomyPage } from './features/taxonomy/TaxonomyPage';
export { UltraUploadPage } from './features/upload/UltraUploadPage';
export { UploadPage } from './features/upload/UploadPage';
export { UsersPage } from './features/users/UsersPage';
