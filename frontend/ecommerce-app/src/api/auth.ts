import client from "@/api/client";
import type {
  ApiResponse,
  LoginSession,
  RegistrationRequest,
  TokenResponse,
  TwoStepSetup,
  TwoStepStatus,
  UserProfile,
} from "@/api/types";

async function token<T>(grant: Record<string, string>): Promise<T> {
  const { data } = await client.post<T>("/auth/token", new URLSearchParams(grant).toString(), {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
  return data;
}

/** An access token, or a ticket when the user has two-step login. */
export async function login(email: string, password: string): Promise<{ accessToken: string } | { ticket: string }> {
  const answer = await token<ApiResponse<TokenResponse> | { ticket: string }>({ grant_type: "password", email, password });
  return "ticket" in answer ? answer : answer.data;
}

/** The second step. Gives the access token. */
export async function loginWithCode(ticket: string, code: string): Promise<string> {
  return (await token<ApiResponse<TokenResponse>>({ grant_type: "login_code", ticket, code })).data.accessToken;
}

export async function getTwoStep(): Promise<TwoStepStatus> {
  return (await client.get<TwoStepStatus>("/user/two-step")).data;
}

export async function setUpTwoStep(password?: string): Promise<TwoStepSetup> {
  return (await client.post<TwoStepSetup>("/user/two-step/setup", { password })).data;
}

/** Gives the backup codes. They are shown only this once. */
export async function enableTwoStep(code: string): Promise<string[]> {
  return (await client.post<{ codes: string[] }>("/user/two-step/enable", { code })).data.codes;
}

export async function disableTwoStep(code: string): Promise<void> {
  await client.post("/user/two-step/disable", { code });
}

export async function register(req: RegistrationRequest): Promise<UserProfile> {
  const { data } = await client.post<ApiResponse<UserProfile>>(
    "/auth/register",
    req,
  );
  return data.data;
}

export async function logout(): Promise<void> {
  await client.post("/auth/logout");
}

export async function changePassword(
  oldPassword: string,
  newPassword: string,
): Promise<void> {
  await client.post("/auth/change-password", { oldPassword, newPassword });
}

export async function me(): Promise<UserProfile> {
  const { data } = await client.get<ApiResponse<UserProfile>>("/user/profile");
  return data.data;
}

export async function updateProfile(
  patch: Partial<Pick<UserProfile, "displayName" | "imageUrl" | "phone" | "shippingAddress" | "billingAddress">>,
): Promise<UserProfile> {
  const { data } = await client.put<ApiResponse<UserProfile>>(
    "/user/profile",
    patch,
  );
  return data.data;
}

/** An admin gives the id of a user. Everybody else gets their own logins. */
const sessionsOf = (userId?: string) => (userId ? `/admin/users/${userId}/sessions` : "/user/sessions");

export async function listSessions(userId?: string): Promise<LoginSession[]> {
  const { data } = await client.get<LoginSession[]>(sessionsOf(userId));
  return data;
}

export async function endSession(id: string, userId?: string): Promise<void> {
  await client.delete(`${sessionsOf(userId)}/${id}`);
}

/** Ends all logins of a user, or all of your own except this one. */
export async function endSessions(userId?: string): Promise<void> {
  await client.delete(sessionsOf(userId));
}
