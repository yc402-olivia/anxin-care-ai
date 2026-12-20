import { displayDay, localTimestamp } from "./part2Model";
import type { ScheduleReport } from "./scheduleModel";

export function ScheduleReportTimes({report,reporter}: {report:ScheduleReport;reporter?:string}) {
  const scheduled=report.arrangement_snapshot.scheduled_time?.slice(0,5);
  const date=displayDay(report.scheduled_date);
  const actual=report.actual_time?.slice(0,5);
  const reported=new Date(report.reported_at);
  const received=Number.isFinite(reported.getTime())?localTimestamp(reported).replace("T"," "):"未知";
  const corrected=report.version>1&&report.updated_at&&Number.isFinite(Date.parse(report.updated_at));
  return <dl className="anx-report-times" aria-label="交班時間（台灣時間）">
    <div><dt>排定時間</dt><dd>{date} {scheduled||"未指定時刻"}</dd></div>
    <div><dt>實際執行時間</dt><dd>{report.status==="completed"?(actual?`${date} ${actual}`:"未記錄"):report.status==="not_done"?"未執行":"尚未確認"}</dd></div>
    <div><dt>首次回報時間</dt><dd>{received}{reporter&&` · ${reporter}`}</dd></div>
    {corrected&&<div><dt>最後更正時間</dt><dd>{localTimestamp(new Date(report.updated_at!)).replace("T"," ")}</dd></div>}
  </dl>;
}
