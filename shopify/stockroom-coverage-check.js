import {collectShopifyDay} from './stockroom-coverage-source.js';
import {readWarehouseDay} from './stockroom-coverage-warehouse.js';
import {compareCoverage} from './stockroom-coverage-compare.js';
const DAY=86400000;
function fresh(value,now){const t=Date.parse(value);return Number.isFinite(t)&&t<=now.getTime()+60000&&now.getTime()-t<=3*DAY;}
// Read-only preview. Publication deliberately remains disabled until the
// invalidation protocol for historical updates is implemented.
export async function checkDay({graphql,bigquery,project,location,day,now=new Date()}){
 const source=await collectShopifyDay({graphql,day});
 const warehouse=await readWarehouseDay({bigquery,project,location,day,sourceIds:source.orders.map(o=>o.id)});
 const result=compareCoverage({...source,...warehouse});
 const feeds=Object.fromEntries(Object.entries(warehouse.feedSync).map(([name,syncedAt])=>[name,{syncedAt,fresh:fresh(syncedAt,now)}]));
 return {day,checkedAt:now.toISOString(),...result,feeds,complete:result.complete&&Object.values(feeds).every(f=>f.fresh)};
}
