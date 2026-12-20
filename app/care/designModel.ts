/** Space-scoped presentation metadata. This is never an authorization grant. */
export type SpaceRole = "administrator" | "caregiver";
export type SpaceMembership = {
  spaceId: string;
  userId: string;
  role: SpaceRole;
  source: "demo" | "verified";
};
export type DemoPortrait = "mother" | "father" | "grandmother";
export type DemoSpace = {
  spaceId: string;
  portrait: DemoPortrait;
  age: number;
  membership: SpaceMembership;
  status: { medication: string; meal: string; activity: string; sleep: string };
  bloodPressure: { systolic: number; diastolic: number };
  heartRate: number;
};
export const spaceRoleLabels: Record<SpaceRole, string> = { administrator: "管理者", caregiver: "照顧者" };

// Demo membership is deliberately accepted only through an explicit demo prop.
// Real access continues to be governed by Supabase policies and server checks.
export function presentationRole(spaceId: string, userId: string | null, ownerId: string, demo?: DemoSpace): SpaceRole | null {
  if (!userId) return null;
  if (ownerId === userId && demo?.spaceId === spaceId && demo.membership.spaceId === spaceId && demo.membership.userId === userId && demo.membership.source === "demo") return demo.membership.role;
  // A legacy profile owner may have had family permissions changed or revoked.
  // Until verified membership is wired in, show no real role instead of inventing admin status.
  return null;
}

/** All values are fictional design examples, not measurements or diagnoses. */
export function demoSpaces(userId: string): DemoSpace[] {
  return (["mother", "father", "grandmother"] as const).map((portrait, index) => {
    const spaceId = `10000000-0000-0000-0000-00000000000${index + 1}`;
    return {
      spaceId, portrait, age: [78, 80, 96][index],
      membership: { spaceId, userId, role: index === 1 ? "caregiver" : "administrator", source: "demo" },
      status: { medication: "已用藥（上午）", meal: "飲食正常", activity: "活動・散步 20 分鐘", sleep: "睡眠・較淺" },
      bloodPressure: { systolic: 128, diastolic: 76 }, heartRate: 72,
    };
  });
}
