import type { ElderlyProfile } from "./profiles.ts";

// Non-owner IDs must come from a server-authorized projection bound to the current session.
export function activeCareSpaces(profiles: ElderlyProfile[], userId: string | null, verifiedIds: string[] = []) {
  return userId ? profiles.filter(profile => (profile.user_id === userId || verifiedIds.includes(profile.id)) && !profile.archived_at) : [];
}
export function selectedCareSpace(profiles: ElderlyProfile[], userId: string | null, selectedId: string, verifiedIds: string[] = []) {
  return activeCareSpaces(profiles, userId, verifiedIds).find(profile => profile.id === selectedId);
}
export function resolveCareView(view: string, hasSelectedSpace: boolean) {
  return !hasSelectedSpace && ["home", "profile", "records", "reminders", "medication", "assistant", "voice", "health", "members", "security", "calendar"].includes(view) ? "spaces" : view;
}
