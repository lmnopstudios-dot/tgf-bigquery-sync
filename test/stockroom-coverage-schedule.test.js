import test from 'node:test';
import assert from 'node:assert/strict';
import {completedLondonDay,selectCoverageDays} from '../shopify/stockroom-coverage-schedule.js';
test('latest completed London day rolls over at local midnight including summer time',()=>{assert.equal(completedLondonDay(new Date('2026-12-04T00:01:00Z')),'2026-12-03');assert.equal(completedLondonDay(new Date('2026-06-03T23:01:00Z')),'2026-06-03');});
test('new cutoff and unresolved dates are retried before historical gaps',()=>{const args={from:'2026-12-01',now:new Date('2026-12-05T12:00:00Z'),evidence:[{day:'2026-12-02',status:'incomplete'},{day:'2026-12-03',status:'complete'}]};assert.deepEqual(selectCoverageDays(args),['2026-12-04','2026-12-02','2026-12-01']);assert.deepEqual(selectCoverageDays({...args,evidence:[...args.evidence.filter(x=>x.day!=='2026-12-02'),{day:'2026-12-02',status:'complete'},{day:'2026-12-04',status:'complete'}]}),['2026-12-01']);});
