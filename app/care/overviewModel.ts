import { eligibleMeasurements, sevenDays, taipeiDay, type Measurement, type Metric } from "./part2Model.ts";
import { metrics, parseHealthNumber } from "./healthMetrics.ts";

// The home cards and detailed chart use the same authorized seven-day measurements.
// Never fall back to a design mock when a real API returns empty or fails.
export function latestMeasurement(rows: Measurement[], profile: string, metric: Metric, now = new Date()) {
  const days = new Set(sevenDays(taipeiDay(now)));
  return eligibleMeasurements(rows, profile, now).filter(row => row.measurement_type === metric &&
    days.has(taipeiDay(new Date(row.measured_at))))
    .sort((a,b) => Date.parse(b.measured_at)-Date.parse(a.measured_at) || b.id.localeCompare(a.id))[0] ?? null;
}
export function latestValue(row: Measurement | null) {
  if (!row) return "—";
  const original=row.details?.original;
  const numbers="systolic" in row.value?[row.value.systolic,row.value.diastolic]:"value" in row.value?[row.value.value]:[];
  if(Array.isArray(original)&&original.length&&original.length===numbers.length&&original.every((raw,i)=>{
    if(typeof raw!=="string")return false;
    const parsed=parseHealthNumber(raw,metrics[row.measurement_type].precision);return "value" in parsed&&parsed.value===numbers[i];
  }))return original.join("/");
  return row.measurement_type === "blood_pressure" && "systolic" in row.value ? `${row.value.systolic}/${row.value.diastolic}` : "value" in row.value ? String(row.value.value) : "—";
}
