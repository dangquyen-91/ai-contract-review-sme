import type { z } from "zod";
import type {
  authFormSchema,
  loginFormSchema,
  registerFormSchema,
} from "@/schemas/auth.schema";

export type AuthMode = "login" | "register";

export type UserRole =
  "administrator" | "manager" | "staff" | "owner" | "expert" | "user";
export type LogoutResult = { loggedOut: true };

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  orgId: string | null;
  hasCompletedOnboarding: boolean;
  /** Chosen once at sign-up; null for accounts that have not chosen yet. */
  accountType?: AccountType | null;
  avatarUrl?: string | null;
  workspace?: Workspace;
  organizationMembership?: { orgId: string; role: "owner" | "staff" } | null;
  /** Internal account created and managed by the organization's Owner. */
  managed?: boolean;
  /** Signed in with a temporary password that must be changed first. */
  mustChangePassword?: boolean;
};

export type LoginFormValues = z.infer<typeof loginFormSchema>;
export type RegisterFormValues = z.infer<typeof registerFormSchema>;
export type AuthFormValues = z.infer<typeof authFormSchema>;

export type LoginInput = LoginFormValues & { invitationToken?: string };
export type AccountType = "personal" | "organization";
export type RegisterInput = Omit<RegisterFormValues, "confirmPassword" | "accountType"> & {
  invitationToken?: string;
  /** Left out for invited accounts: they join the inviting organization. */
  accountType?: AccountType;
};

export type AuthSession = {
  user: AuthUser;
};
export type EmailVerificationChallenge = {
  verificationRequired: true;
  challengeId: string;
  email: string;
  expiresAt: string;
  resendAfterSeconds: number;
};
export type AuthNavigationContext = {
  invitationToken?: string;
  returnTo?: string;
};
export type AuthFormProps = AuthNavigationContext & { mode: AuthMode };
export type ResolvedAuthFormProps = AuthFormProps & { invitedEmail?: string };
export type GoogleSignInOptions = AuthNavigationContext & {
  invitedEmail?: string;
  remember?: boolean;
  disabled?: boolean;
  onBusyChange: (busy: boolean) => void;
};
export type EmailVerificationOptions = AuthNavigationContext & {
  initialChallenge: EmailVerificationChallenge;
  onBack: () => void;
};
export type AuthResult = AuthSession | EmailVerificationChallenge;

export type RefreshTokenResult = {
  refreshed: true;
};

export type AuthMutationVariables =
  | { mode: "login"; data: LoginInput }
  | { mode: "register"; data: RegisterInput };

export type Workspace = "personal" | "organization";

export type WorkspaceSummary = {
  key: Workspace;
  id: string;
  name: string;
  role: "owner" | "staff" | null;
  status: "active" | "expired" | "unsubscribed";
  plan: { code: string; name: string } | null;
  analysis: { available: number; limit: number };
  drafting: { available: number; limit: number };
};
