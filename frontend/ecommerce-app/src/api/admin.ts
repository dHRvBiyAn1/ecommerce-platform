import client from "@/api/client";
import type { ApiResponse, UserProfile } from "@/api/types";

export interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
}

export interface Role {
  id: string;
  name: string;
}

export async function listAdminUsers(page = 0, size = 100): Promise<PageResponse<UserProfile>> {
  const { data } = await client.get<ApiResponse<PageResponse<UserProfile>>>(
    "/admin/users",
    { params: { page, size } },
  );
  return data.data;
}

export async function getAdminUser(userId: string): Promise<UserProfile> {
  const { data } = await client.get<ApiResponse<UserProfile>>(`/admin/users/${userId}`);
  return data.data;
}

export async function setUserActive(userId: string, active: boolean): Promise<UserProfile> {
  const { data } = await client.put<ApiResponse<UserProfile>>(
    `/admin/users/${userId}/active`,
    null,
    { params: { active } },
  );
  return data.data;
}

export async function setUserRoles(userId: string, roles: string[]): Promise<UserProfile> {
  const { data } = await client.put<ApiResponse<UserProfile>>(
    `/admin/users/${userId}/roles`,
    { roles },
  );
  return data.data;
}

export async function listRoles(): Promise<Role[]> {
  const { data } = await client.get<ApiResponse<Role[]>>("/admin/roles");
  return data.data;
}

export async function updateUser(
  userId: string,
  changes: { displayName?: string; phone?: string },
): Promise<UserProfile> {
  const { data } = await client.put<ApiResponse<UserProfile>>(`/admin/users/${userId}`, changes);
  return data.data;
}

/** A note of the team. The customer never sees it. */
export interface UserNote {
  id: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export async function listNotes(userId: string): Promise<UserNote[]> {
  const { data } = await client.get<UserNote[]>(`/admin/users/${userId}/notes`);
  return data;
}

export async function addNote(userId: string, text: string): Promise<UserNote> {
  const { data } = await client.post<UserNote>(`/admin/users/${userId}/notes`, { text });
  return data;
}

export async function deleteNote(userId: string, noteId: string): Promise<void> {
  await client.delete(`/admin/users/${userId}/notes/${noteId}`);
}
