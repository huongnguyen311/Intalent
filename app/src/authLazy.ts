import { lazy, type ComponentType } from 'react';

/* Lazy handles for the auth pages (one chunk, authPages). Aliased to ./authPages under vitest (vite.config.ts). */
type Pages = typeof import('./authPages');
let chunk: Promise<Pages> | undefined;
const load = () => (chunk ??= import('./authPages'));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const page = <K extends keyof Pages>(k: K): Pages[K] => lazy(() => load().then((m) => ({ default: m[k] as ComponentType<any> }))) as unknown as Pages[K];

export const AcceptInvitePage = page('AcceptInvitePage');
export const CareersSlugRedirect = page('CareersSlugRedirect');
export const ForgotPasswordPage = page('ForgotPasswordPage');
export const ResetPasswordPage = page('ResetPasswordPage');
export const SignupPage = page('SignupPage');
export const VerifyEmailPage = page('VerifyEmailPage');
export const InboxPage = page('InboxPage');
export const LoginPage = page('LoginPage');
