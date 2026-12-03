import test from 'node:test';
import assert from 'node:assert/strict';
import {checkDay} from '../shopify/stockroom-coverage-check.js';
const graphql=async q=>q.includes('StockroomCount')?{ordersCount:{count:0,precision:'EXACT'}}:{orders:{nodes:[],pageInfo:{hasNextPage:false,endCursor:null}}};
const bq=ts=>({query:async()=>[[{locations:[],customers:[],lines:[],location_sync:ts[0],customer_sync:ts[1],line_sync:ts[2]}]]});
test('fresh complete empty day is distinct from stale feed',async()=>{const args={graphql,project:'gf-full-data',location:'EU',day:'2026-12-03',now:new Date('2026-12-04T12:00:00Z')};let r=await checkDay({...args,bigquery:bq(Array(3).fill('2026-12-04T10:00:00Z'))});assert.equal(r.complete,true);r=await checkDay({...args,bigquery:bq(['2026-12-04T10:00:00Z','2026-11-10T10:00:00Z','2026-12-04T10:00:00Z'])});assert.equal(r.complete,false);assert.equal(r.feeds.order_customers.fresh,false);});
