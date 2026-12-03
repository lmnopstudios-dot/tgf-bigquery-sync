// Pure comparison contract for the Stockroom reconciliation. It never reads or
// writes a warehouse; callers must establish a consistent source snapshot.
const STATUSES=new Set(['AUTHORIZED','EXPIRED','PAID','PARTIALLY_PAID','PARTIALLY_REFUNDED','PENDING','REFUNDED','VOIDED']);
const ELIGIBLE=new Set(['PAID','PARTIALLY_REFUNDED']);
const MATRIXIFY='gid://shopify/App/1758145';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sortedSettings=v=>Array.isArray(v)&&v.every(x=>typeof x==='string')?[...new Set(v.map(x=>x.trim()).filter(Boolean))].sort():null;
const qty=n=>Number.isSafeInteger(n)&&n>=0;
const reasons=()=>({source_incomplete:0,invalid_order:0,unknown_status:0,missing_location:0,extra_location:0,location_mismatch:0,missing_customer:0,customer_mismatch:0,missing_line:0,extra_line:0,line_mismatch:0,invalid_line:0});
function indexed(rows,key,errors){
 const m=new Map();
 if(!Array.isArray(rows)){errors.source_incomplete++;return m;}
 for(const r of rows){const k=key(r);if(!k||m.has(k)){errors.source_incomplete++;continue;}m.set(k,r);}
 return m;
}
/**
 * All input arrays describe the same London reporting day and use normalized
 * IDs. sourceComplete is true only after successful order and nested-line
 * pagination, exact independent order count and snapshot stability checks.
 * Feed arrays must include all records, including ineligible orders.
 */
export function compareCoverage({sourceComplete,orders,locations,customers,lines}){
 const issues=reasons();if(sourceComplete!==true)issues.source_incomplete++;
 const source=indexed(orders,x=>x?.id,issues),loc=indexed(locations,x=>x?.orderId,issues),cust=indexed(customers,x=>x?.orderId,issues);
 const warehouseLines=indexed(lines,x=>x?.orderId&&x?.id?JSON.stringify([x.orderId,x.id]):null,issues),expectedLines=new Map();
 let eligible=0;
 for(const [id,o] of source){
  if(typeof o.status!=='string'||!STATUSES.has(o.status)){issues.unknown_status++;continue;}
  if(typeof o.cancelled!=='boolean'||!(o.appId===null||typeof o.appId==='string')||typeof o.channel!=='string'||!(o.locationId===null||typeof o.locationId==='string')){issues.invalid_order++;continue;}
  if(o.appId===MATRIXIFY)continue;
  const l=loc.get(id),c=cust.get(id);
  if(!l)issues.missing_location++;else if(!same([l.appId,l.channel,l.locationId],[o.appId,o.channel,o.locationId]))issues.location_mismatch++;
  if(!c)issues.missing_customer++;else if(!same([c.status,c.cancelled,c.appId],[o.status,o.cancelled,o.appId]))issues.customer_mismatch++;
  if(o.cancelled||!ELIGIBLE.has(o.status))continue;
  eligible++;
  if(!Array.isArray(o.lines)||o.lines.length===0){issues.source_incomplete++;continue;}
  for(const line of o.lines){
   const key=line?.id?JSON.stringify([id,line.id]):null,settings=sortedSettings(line?.settings);
   if(!key||expectedLines.has(key)){issues.source_incomplete++;continue;}
   if(!qty(line.quantity)||typeof line.shipping!=='boolean'||typeof line.giftCard!=='boolean'||settings===null){issues.invalid_line++;continue;}
   expectedLines.set(key,{...line,settings});
  }
 }
 for(const [id,l] of loc)if(!source.has(id)&&l.appId!==MATRIXIFY)issues.extra_location++;
 for(const [key,s] of expectedLines){
  const w=warehouseLines.get(key);if(!w){issues.missing_line++;continue;}
  const settings=sortedSettings(w.settings);
  if(!qty(w.quantity)||typeof w.shipping!=='boolean'||typeof w.giftCard!=='boolean'||settings===null){issues.invalid_line++;continue;}
  if(!same([s.productId,s.variantId,s.quantity,s.shipping,s.giftCard,s.settings],[w.productId,w.variantId,w.quantity,w.shipping,w.giftCard,settings]))issues.line_mismatch++;
 }
 for(const [key,w] of warehouseLines){const o=source.get(w.orderId);if(o&&o.appId!==MATRIXIFY&&!o.cancelled&&ELIGIBLE.has(o.status)&&!expectedLines.has(key))issues.extra_line++;}
 return {complete:Object.values(issues).every(n=>n===0),source_orders:source.size,eligible_orders:eligible,source_lines:expectedLines.size,issues};
}
