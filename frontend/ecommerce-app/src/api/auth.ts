import client from "@/api/client";
import type {
  ApiResponse,
  LoginSession,
  RegistrationRequest,
  TokenResponse,
  UserProfile,
} from "@/api/types";

export async function login(email: string, password: string): Promise<TokenResponse> {
  const params = new URLSearchParams({
    grant_type: "password",
    email,
    password,
  });
  const { data } = await client.post<ApiResponse<TokenResponse>>(
    "/auth/token",
    params.toString(),
    { headers: { "Content-Type": "application/x-www-form-urlencoded" } },
  );
  return data.data;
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
