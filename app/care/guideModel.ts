import type { SpaceContext } from "./part2Model";
type Access = Pick<SpaceContext, "can_contribute" | "can_manage">;

export function guideSteps({can_contribute:write}: Access) {
  return [
    {id:"home", icon:"home", label:"今日", title:"還有哪些事要確認？",
      text:write?"先看「待回報」。事情做完了，或確認今天沒做，都可以點「回報」讓家人知道。":"先看「待回報」和「今日動態」，了解哪些事還在等家人回覆。"},
    ...(write?[{id:"add", icon:"plus", label:"新增", title:"剛發生的事，現在記下來",
      text:"剛喝完水？點「新增」→「飲食」，把紀錄類型改成「喝水」。已排定的用藥則選「用藥」回報。" } as const]:[]),
    {id:"records", icon:"records", label:"紀錄", title:"想知道昨天吃了什麼？",
      text:"在「紀錄」切換日期，再選「飲食」。點開一筆紀錄，就能查看詳細內容。"},
    {id:"reminders", icon:"agenda", label:"安排", title:"接下來有哪些行程？",
      text:write?"在「安排」選日期，點「新增安排」排入回診或日常照護。切到「月曆」就能看整個月。":"在「安排」查看每天的行程，切到「月曆」就能看整個月。"},
  ] as const;
}

export function practiceTasks(access:Access) {
  return [
    ...(access.can_contribute?[{id:"add",label:"打開新增選單，認識紀錄分類"} as const]:[]),
    {id:"records",label:"打開紀錄，看看過去的照護內容"},
    {id:"reminders",label:"打開安排，查看接下來的行程"},
    ...(access.can_manage?[{id:"members",label:"查看照護成員與權限"} as const]:[]),
  ] as const;
}
export type PracticeId = ReturnType<typeof practiceTasks>[number]["id"];
export type GuideProgress = { stage:"tour"|"practice"|"hidden"; visited:PracticeId[] };
export function readGuide(raw:string|null):GuideProgress {
  const fresh:GuideProgress={stage:"tour",visited:[]};
  if (!raw) return fresh;
  try {
    const {stage,visited}=JSON.parse(raw);
    if (!["tour","practice","hidden"].includes(stage)||!Array.isArray(visited)) return fresh;
    return {stage,visited:practiceTasks({can_contribute:true,can_manage:true}).map(t=>t.id).filter(id=>visited.includes(id))};
  } catch { return fresh; }
}
