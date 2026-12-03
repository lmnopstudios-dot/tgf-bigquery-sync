// Read-only Shopify source capture. No output contains customer details.
const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const gid=(v,k)=>typeof v==='string'&&new RegExp('^gid://shopify/'+k+'/[0-9]+$').test(v);
function midnight(day){
 if(!/^\d{4}-\d\d-\d\d$/.test(day))throw Error('INVALID_DAY');
 const target=Date.parse(day+'T00:00:00Z');if(!Number.isFinite(target)||new Date(target).toISOString().slice(0,10)!==day)throw Error('INVALID_DAY');
 let guess=target;
 for(let i=0;i<3;i++){const p=Object.fromEntries(fmt.formatToParts(new Date(guess)).map(x=>[x.type,x.value]));const actual=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);guess+=target-actual;}
 return new Date(guess).toISOString();
}
export function londonDayBounds(day){const next=new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString().slice(0,10);return {start:midnight(day),end:midnight(next)};}
const page='pageInfo{hasNextPage endCursor}';
const summary='id updatedAt';
const lineFields='id product{id} variant{id} currentQuantity requiresShipping isGiftCard customAttributes{key value}';
const details=`${summary} createdAt displayFinancialStatus cancelledAt app{id name} retailLocation{id} lineItems(first:50){${page} nodes{${lineFields}}}`;
function connection(c){if(!c||!Array.isArray(c.nodes)||typeof c.pageInfo?.hasNextPage!=='boolean')throw Error('INVALID_CONNECTION');}
function stamp(s){if(typeof s!=='string'||!Number.isFinite(Date.parse(s)))throw Error('INVALID_TIMESTAMP');return new Date(s).toISOString();}
async function walk(first,next,visit,limit){let c=first,cursor=null;const seen=new Set();for(let n=0;n<limit;n++){connection(c);for(const item of c.nodes)await visit(item);if(!c.pageInfo.hasNextPage)return;if(!c.pageInfo.endCursor||!c.nodes.length||seen.has(c.pageInfo.endCursor))throw Error('INVALID_CURSOR');cursor=c.pageInfo.endCursor;seen.add(cursor);c=await next(cursor);}throw Error('PAGINATION_LIMIT');}
export async function collectShopifyDay({graphql,day,maxCalls=600,maxOrders=20000}){
 const {start,end}=londonDayBounds(day),search=`created_at:>='${start}' created_at:<'${end}'`;let calls=0;
 const read=async(q,v)=>{if(++calls>maxCalls)throw Error('CALL_LIMIT');return graphql(q,v);};
 const count=async()=>{const r=await read('query StockroomCount($search:String!){ordersCount(query:$search){count precision}}',{search});if(r?.ordersCount?.precision!=='EXACT'||!Number.isSafeInteger(r.ordersCount.count)||r.ordersCount.count<0||r.ordersCount.count>maxOrders)throw Error('INEXACT_ORDER_COUNT');return r.ordersCount.count;};
 const expected=await count(),orders=[],seen=new Map();
 const orderPage=async(cursor,full)=>(await read(`query StockroomOrders($search:String!,$cursor:String){orders(first:50,after:$cursor,sortKey:CREATED_AT,query:$search){${page} nodes{${full?details:summary}}}}`,{cursor,search})).orders;
 await walk(await orderPage(null,true),c=>orderPage(c,true),async o=>{
  if(!gid(o?.id,'Order')||seen.has(o.id)||stamp(o.createdAt)<start||stamp(o.createdAt)>=end)throw Error('INVALID_ORDER');
  const updated=stamp(o.updatedAt);seen.set(o.id,updated);const lines=[],lineIds=new Set();
  await walk(o.lineItems,async cursor=>{const r=await read(`query StockroomLines($id:ID!,$cursor:String!){order(id:$id){id updatedAt lineItems(first:50,after:$cursor){${page} nodes{${lineFields}}}}}`,{id:o.id,cursor});if(r.order?.id!==o.id||stamp(r.order.updatedAt)!==updated)throw Error('ORDER_CHANGED');return r.order.lineItems;},async l=>{
   if(!gid(l?.id,'LineItem')||lineIds.has(l.id)||!Array.isArray(l.customAttributes))throw Error('INVALID_LINE');lineIds.add(l.id);
   lines.push({id:l.id,productId:l.product?.id??null,variantId:l.variant?.id??null,quantity:l.currentQuantity,shipping:l.requiresShipping,giftCard:l.isGiftCard,settings:l.customAttributes.filter(a=>a?.key==='Eye Ring Setting').map(a=>a.value)});
  },maxCalls);
  orders.push({id:o.id,status:o.displayFinancialStatus,cancelled:o.cancelledAt!==null,appId:o.app?.id??'',channel:(o.app?.name??'').trim().toLowerCase(),locationId:o.retailLocation?.id??null,lines});
 },maxCalls);
 if(orders.length!==expected||await count()!==expected)throw Error('ORDER_COUNT_CHANGED');
 const confirmed=new Set();await walk(await orderPage(null,false),c=>orderPage(c,false),async o=>{if(!seen.has(o.id)||confirmed.has(o.id)||seen.get(o.id)!==stamp(o.updatedAt))throw Error('SOURCE_CHANGED');confirmed.add(o.id);},maxCalls);
 if(confirmed.size!==expected||await count()!==expected)throw Error('SOURCE_CHANGED');
 return {sourceComplete:true,orders,calls};
}
