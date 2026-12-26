// Hand-curated aliases supplement the official catalogs. Never infer related allergies.
// Reference names: medlineplus.gov/druginfo/drug_Pa.html and Taiwan FDA OTC analgesic guide.
const names = [
  ["Penicillin","盤尼西林","青黴素"],
  ["Penicillin G","青黴素 G","盤尼西林 G"],
  ["Penicillin V","青黴素 V","盤尼西林 V"],
  ["Penicillamine","青黴胺"],
  ["Amoxicillin","安莫西林","阿莫西林"],["Ampicillin","安比西林"],
  ["Aspirin","阿斯匹林","阿斯匹靈","阿司匹林"],["Ibuprofen","布洛芬","異布洛芬"],
  ["Acetaminophen","乙醯胺酚","Paracetamol"],["Naproxen","萘普生"],
  ["Diclofenac","雙氯芬酸"],["Celecoxib","塞來昔布"],
  ["Azithromycin","阿奇黴素"],["Erythromycin","紅黴素"],["Clindamycin","克林黴素"],
  ["Tetracycline","四環黴素"],["Doxycycline","多西環素"],["Vancomycin","萬古黴素"],
  ["Cefazolin"],["Cephalexin"],["Ceftriaxone"],["Ciprofloxacin"],["Levofloxacin"],
  ["Gentamicin"],["Sulfamethoxazole"],["Trimethoprim"],["Metronidazole"],
  ["Allopurinol"],["Carbamazepine"],["Phenytoin"],["Lamotrigine"],
  ["Codeine","可待因"],["Morphine","嗎啡"],["Lidocaine","利多卡因"]
];
export const normalizeDrug=(value:string)=>value.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();

type Row = [string,string,number,number];
export function indexDrugs(rows:Row[]){
  return rows.map(([name,alt,kind,group])=>({name,alt,kind,group,key:name.toLowerCase(),other:alt.toLowerCase()}));
}
type Index = ReturnType<typeof indexDrugs>;
type Result = {group?:number;name:string;match:string;detail:string;start:number;length:number;rank:number};

export function suggestDrugs(text:string, entries:string[], index?:Index){
  const query=normalizeDrug(text);
  if(!query || (query.length<2 && !/\p{Script=Han}/u.test(query)))return [];
  const saved=new Set(entries.map(normalizeDrug));
  const buckets:Result[][]=Array.from({length:12},()=>[]);
  const limit=index?40:5;
  for(const aliases of names){
    if(aliases.some(name=>saved.has(normalizeDrug(name)))){
      aliases.forEach(name=>saved.add(normalizeDrug(name)));
      continue;
    }
    const match=aliases.find(name=>normalizeDrug(name)===query) ??
      aliases.find(name=>normalizeDrug(name).startsWith(query)) ??
      aliases.find(name=>normalizeDrug(name).includes(query));
    if(!match)continue;
    const start=normalizeDrug(match).indexOf(query);
    const rank=normalizeDrug(match)===query?0:start===0?4:8;
    const name=/\p{Script=Han}/u.test(match)?match:aliases[0];
    buckets[rank].push({name,match,detail:match===aliases[0]?"":aliases[0],start,length:query.length,rank});
  }
  // Keep the best matching brand for each formula, even if an exact
  // product match occurs later in the catalog than a shorter partial match.
  const selected=new Set<number>();
  if(index && entries.length)for(const {key,group} of index){
    if(group && saved.has(key))selected.add(group);
  }
  const seen=buckets.map(()=>new Set<number>());
  if(index)for(const {name,alt,kind,key,other,group} of index){
    const a=key.indexOf(query), b=other.indexOf(query);
    if(a<0 && b<0)continue;
    if(saved.has(key) || (other && saved.has(other)))continue;
    const translated=b>=0 && (a<0 || b<a || other===query);
    const start=translated?b:a;
    const rank=(key===query || other===query?0:start===0?4:8)+kind;
    if(group && (seen[rank].has(group) || selected.has(group)))continue;
    if(buckets[rank].length>=limit)continue;
    if(group)seen[rank].add(group);
    const detail=[translated?name:alt,kind===3?"舊許可證":""].filter(Boolean).join(" · ");
    buckets[rank].push({name,group,match:translated?alt:name,detail,start,length:query.length,rank});
  }
  const results:Result[]=[];
  for(const row of buckets.flat()){
    const key=normalizeDrug(row.name);
    if(saved.has(key) || (row.group && selected.has(row.group)))continue;
    if(row.group)selected.add(row.group);
    saved.add(key);
    results.push(row);
    if(results.length===limit)break;
  }
  return results;
}
