const DAY=86400000;
const dateMs=s=>{if(typeof s!=='string'||!/^\d{4}-\d\d-\d\d$/.test(s))throw Error('Invalid date');const n=Date.parse(s+'T00:00:00Z');if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==s)throw Error('Invalid date');return n;};
const asDate=n=>new Date(n).toISOString().slice(0,10);
export function completedLondonDay(now=new Date()){
 if(!Number.isFinite(now.getTime()))throw Error('Invalid clock');
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 return asDate(dateMs(day)-DAY);
}
// Prioritize the latest completed day, then unresolved days, then unchecked
// history. The caller must invalidate affected days when source data changes.
export function selectCoverageDays({from,now=new Date(),evidence=[],limit=30}){
 const start=dateMs(from),end=dateMs(completedLondonDay(now));
 if(!Number.isSafeInteger(limit)||limit<1||limit>366||start>end)throw Error('Invalid coverage bounds');
 const states=new Map();for(const e of evidence){dateMs(e.day);if(states.has(e.day)||!['complete','incomplete'].includes(e.status))throw Error('Invalid evidence');states.set(e.day,e.status);}
 const dates=[];for(let n=start;n<=end;n+=DAY)dates.push(asDate(n));
 const cutoff=asDate(end),result=[];
 if(states.get(cutoff)!=='complete')result.push(cutoff);
 for(const day of dates)if(day!==cutoff&&states.get(day)==='incomplete')result.push(day);
 for(const day of dates)if(day!==cutoff&&!states.has(day))result.push(day);
 return result.slice(0,limit);
}
