import { validCareDate } from "./arrangements.ts";
import { metrics, recordGroups, type Metric, type RecordGroup } from "./part2Model.ts";
import { scheduleFilters, type ScheduleFilter } from "./scheduleModel.ts";

const paths={spaces:"spaces",home:"overview",records:"care-records",reminders:"care-plan",medication:"medications",calendar:"calendar",health:"health",voice:"assistant",assistant:"visit",members:"family",profiles:"profiles",profile:"profile",settings:"settings",security:"security"} as const;
export type CareView=keyof typeof paths;
export const calendarRanges=["day","week","month"] as const;
export type CalendarRange=typeof calendarRanges[number];
export type CareRoute={view:CareView;space?:string;date?:string;item?:string;metric?:Metric;filter?:ScheduleFilter;group?:RecordGroup;range?:CalendarRange};
const views=Object.keys(paths) as CareView[];
const validId=(value:string|null)=>value&&/^[a-z0-9_-]{1,80}$/i.test(value)?value:undefined;
export function careHref({view,space,date,item,metric,filter,group,range}:CareRoute){
  const query=new URLSearchParams();
  if(space)query.set("space",space);
  if(date)query.set("date",date);
  if(item)query.set("item",item);
  if(metric)query.set("type",metric.replaceAll("_","-"));
  if(filter&&filter!=="all")query.set("filter",filter);
  if(group)query.set("group",group);
  if(view==="calendar"&&range&&range!=="month")query.set("range",range);
  return `#/${paths[view]}${query.size?`?${query}`:""}`;
}
export function readCareRoute(hash:string):CareRoute|null {
  if(!hash||hash==="#")return {view:"spaces"};
  if(!hash.startsWith("#/"))return null;
  const [path,query]=hash.slice(2).split("?");
  const view=views.find(key=>paths[key]===path);
  if(!view)return null;
  const params=new URLSearchParams(query),date=params.get("date"),metric=params.get("type")?.replaceAll("-","_"),filter=params.get("filter"),group=params.get("group");
  return {view,space:validId(params.get("space")),item:validId(params.get("item")),date:date&&validCareDate(date)?date:undefined,
    metric:metric&&Object.hasOwn(metrics,metric)?metric as Metric:undefined,filter:filter&&Object.hasOwn(scheduleFilters,filter)?filter as ScheduleFilter:undefined,
    group:group&&Object.hasOwn(recordGroups,group)?group as RecordGroup:undefined,
    range:view==="calendar"?calendarRanges.find(range=>range===params.get("range")):undefined};
}
export function writeCareRoute(route:CareRoute,replace=false){
  const hash=careHref(route);
  if(window.location.hash===hash)return;
  // Do not use server requests or change the auth callback. Links expose only local resource identifiers in the fragment.
  window.history[replace?"replaceState":"pushState"](null,"",hash);
}
