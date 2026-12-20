import { displayDay, localTimestamp, taipeiDay, type Measurement } from "./part2Model";
import { latestValue } from "./overviewModel";
import { contextLabels, inspectMeasurement } from "./healthMetrics";

export function MeasurementSummary({ row, unit, compact = false }: { row: Measurement | null; unit: string; compact?: boolean }) {
  if (!row) return <p className={compact ? "anx-metric-empty" : "anx-measure-empty"}>尚無量測</p>;
  const measured = new Date(row.measured_at);
  const failed=row.details?.quality==="FAILED"||"unavailable" in row.value;
  const unverified=!failed&&(row.details?.quality==="UNVERIFIED"||inspectMeasurement(row).state!=="VALID");
  const flags=!failed&&!unverified?row.details?.assessment:undefined;
  const urgent=flags?.clinical==="CLINICAL_ALERT", review=flags?.reference==="OUT_OF_REFERENCE";
  const label=failed?"未取得有效量測":unverified?"未驗證原始紀錄":urgent||!compact&&review?flags?.labels.join("；")||"需關注":!compact&&(!flags||flags.reference==="NOT_ASSESSED")?"尚未評估":null;
  return <>
    {!failed&&<p className={compact ? "anx-metric-value" : "anx-measure-value"}>{latestValue(row)} <span>{row.unit||unit}</span></p>}
    {label&&<p className="anx-health-badge" data-status={urgent?"alert":review?"review":"neutral"}>{label}</p>}
    <p className="anx-measure-meta"><time dateTime={row.measured_at}>{displayDay(taipeiDay(measured))} {localTimestamp(measured).slice(11)}</time></p>
    {!compact && <><p className="anx-measure-meta">手動輸入 · {contextLabels[row.details?.context||"unknown"]||"未指定"} · 台灣時間{row.details?.confirmed_at?" · 已核對輸入":""}</p>
      {row.details?.device_note&&<p className="care-note-text">{row.details.device_note}</p>}
      {flags?.notice&&review&&<p className="anx-form-help">{flags.notice}</p>}</>}
  </>;
}
