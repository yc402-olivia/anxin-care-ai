// Synthetic seed only. No production account, patient, contact, token or database connection.
export function reviewFixture(date = new Date()) {
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(date);
  const now = date.toISOString();
  const user = "00000000-0000-0000-0000-000000000001";
  const profile = "10000000-0000-0000-0000-000000000001";
  const arrangements = [
    { id: "20000000-0000-0000-0000-000000000001", title: "早餐（合成示範）", category: "meals", scheduled_time: "08:00", requires_confirmation: true },
    { id: "20000000-0000-0000-0000-000000000002", title: "下午散步（合成示範）", category: "activity", scheduled_time: "15:00", requires_confirmation: true },
    { id: "20000000-0000-0000-0000-000000000003", title: "休息與陪伴（合成示範）", category: "general", scheduled_time: null, requires_confirmation: false },
  ].map(row => ({ ...row, elderly_profile_id: profile, user_id: user, description: "僅供介面審查，不是醫療指示。", recurrence_type: "daily", recurrence_days: [], scheduled_date: null, effective_from: day, effective_until: null, is_active: true, created_at: now, updated_at: now }));
  return {
    elderly_profiles: ["媽媽", "爸爸", "奶奶"].map((name, index) => ({ id: `10000000-0000-0000-0000-00000000000${index + 1}`, user_id: user, name, birth_date: null, primary_caregiver: "", emergency_name: "", emergency_phone: "", care_notes: "以下為合成示範資料：\n夜間起床需要攙扶\n交談時請放慢速度", allergies: "", medical_conditions: "", mobility_notes: "", dietary_notes: "", archived_at: null, created_at: now, updated_at: now, chronic_conditions: [], allergy_status: "unknown", mobility_status: null, emergency_relationship: "", completion_dismissed: true, primary_caregiver_member_id: null, creator_relationship: null, medication_allergy_status: "unknown", medication_allergies: [], medication_allergy_confirmed: true })),
    care_team_members: [],
    care_daily_records: [{ id: "30000000-0000-0000-0000-000000000001", user_id: user, elderly_profile_id: profile, record_date: day, category: "activity", notes: "今天一起在室內活動。（合成示範紀錄，非真實健康資料）", created_at: now, updated_at: now }],
    care_arrangements: arrangements,
    care_arrangement_reports: [{ id: "40000000-0000-0000-0000-000000000001", arrangement_id: arrangements[0].id, elderly_profile_id: profile, user_id: user, scheduled_date: day, status: "completed", notes: "合成示範回報", reported_by: user, reported_at: now, actual_time: null, arrangement_snapshot: arrangements[0], version: 1, created_at: now, updated_at: now }],
  };
}
