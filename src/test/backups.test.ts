import { describe, expect, it } from "vitest";
import { BACKUP_KEYS, createBackup, parseBackup, restoreBackup, type LocalStore } from "@/lib/backups";
function store(data: Record<string,string> = {}): LocalStore {
  return {getItem:key=>data[key] ?? null,setItem:(key,v)=>{data[key]=v;},removeItem:key=>{delete data[key];}};
}
const source = () => store({
  "saldo-cost-entries": JSON.stringify([{id:"expense",kind:"expense",name:"Laptop",amount:1000.5,date:"2026-12-19",frequency:"once",paymentMethod:"card",cardId:"nu",installments:3,advances:{"3":{date:"2026-12-19",discount:20}}}]),
  "saldo-credit-cards": JSON.stringify([{id:"nu",nickname:"Nubank",closingDay:10,dueDay:17}]),
  "saldo-card-billing": JSON.stringify({saved:{nu:1000},paid:{nu:{"2026-12-17":{total:500,savedUsed:300}}}}),
  "saldo-card-savings": JSON.stringify({nu:1000}),
  "saldo-salary":"3.000,50",
  "saldo-weekly-plans": JSON.stringify({"2026-12-21":{income:"1.000",spending:"200,50"}}),
  "saldo-card-funding-plans":JSON.stringify({nu:{due:"2027-01-17",start:"2026-12-21",deadline:"2027-01-11",frequency:"weekly"}}),
});
describe("complete local backups", () => {
  it("round trips all Saldo data without touching unrelated storage", () => {
    const s=source(); const backup=createBackup(s); const target=store({unrelated:"keep","saldo-entries":"[]"});
    restoreBackup(target,parseBackup(JSON.stringify(backup)));
    for(const key of BACKUP_KEYS) expect(target.getItem(key)).toBe(s.getItem(key));
    expect(target.getItem("unrelated")).toBe("keep");
  });
  it.each(["broken", "{}", '{"format":"other"}'])("rejects invalid backup %s without changing data",text=>{
    const s=source(),before=createBackup(s).data;
    expect(()=>parseBackup(text)).toThrow();
    expect(createBackup(s).data).toEqual(before);
  });
  it("rejects invalid amounts and incomplete backups before restore",()=>{
    const s=source(),b=createBackup(s);
    b.data["saldo-card-savings"]='{"nu":-5}';
    expect(()=>restoreBackup(s,b)).toThrow();
    expect(s.getItem("saldo-card-savings")).toBe('{"nu":1000}');
    delete b.data["saldo-card-savings"];
    expect(()=>parseBackup(JSON.stringify(b))).toThrow();
  });
  it("rejects entries with missing cards",()=>{
    const b=createBackup(source());b.data["saldo-credit-cards"]="[]";
    expect(()=>parseBackup(JSON.stringify(b))).toThrow();
  });
  it("rolls back all keys if writing fails partway through",()=>{
    const target=store({"saldo-cost-entries":"[]","saldo-salary":"200"});
    const before=createBackup(target).data;const set=target.setItem;let once=true;
    target.setItem=(key,v)=>{if(key==="saldo-card-billing" && once){once=false;throw new Error("Full");}set(key,v);};
    expect(()=>restoreBackup(target,createBackup(source()))).toThrow();
    expect(createBackup(target).data).toEqual(before);
  });
});
