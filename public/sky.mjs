import {viewpoints,defaultSite,summit} from './viewpoints.mjs';
import terrain from './horizon.mjs';
const A = globalThis.Astronomy;
export const minute = 60000, hour = 60 * minute, day = 24 * hour;
// Geometric altitude of the Sun's centre at the observation deck, in degrees.
export const lunarGoldSunLimit = -12, silverSunLimit = -10;
export const localDate = (t = Date.now()) => new Date(t + 8 * hour).toISOString().slice(0,10);
export const midnight = date => Date.parse(date + 'T00:00:00+08:00');
export function clock(t, date) {
  if (!Number.isFinite(t)) return '—';
  const rounded = Math.round(t/minute)*minute;
  return (date && localDate(rounded)>date ? '次日 ' : '') +
    new Date(rounded+8*hour).toISOString().slice(11,16);
}
export const shift = (date, n) => localDate(midnight(date) + n*day);
const observers=Object.fromEntries(Object.values(viewpoints).map(({id,lat,lon})=>[id,new A.Observer(lat,lon,terrain.sites[id].ground+2)]));
export const site=observers[defaultSite];
export const peak = new A.Observer(summit.lat,summit.lon,summit.height);
const rad = Math.PI/180;
const round = Math.round;
function position(body, time, where) {
  const t = new Date(time);
  const eq = A.Equator(body,t,where,true,true);
  const p = A.Horizon(t,where,eq.ra,eq.dec);
  return {az:p.azimuth, alt:p.altitude};
}
function horizon(az, profile) {
  if (az<0 || az>180) return 90;
  const i = Math.min(359, Math.floor(az*2));
  return profile[i]+(profile[i+1]-profile[i])*(az*2-i);
}
// Topocentric upper limb, approximate refraction scaled by air density.
function clearance(p, profile, density, radius) {
  return p.alt + radius + density*A.Refraction('normal',p.alt) - horizon(p.az,profile);
}
function direct(p, radius) {
  return clearance(p,terrain.peak,0.50,radius)>=0;
}
function visibleRise(body, rise, site,profile) {
  if (rise===null) return null;
  for (let i=0;i<=180;i++) {
    const time=rise+i*minute;
    if (clearance(position(body,time,site),profile,0.71,0.26)>=0) return time;
  }
  return null;
}
function riseSetAt(site,body,direction,start) {
  const result=A.SearchRiseSet(body,site,direction,new Date(start),1.01);
  const t=result?.date.getTime();
  return t>=start && t<start+day ? t : null;
}
function crossAt(site,start,direction,altitude) {
  return A.SearchAltitude('Sun',site,direction,new Date(start),1.01,altitude).date.getTime();
}
function spans(start,end,accept,step=2*minute) {
  const windows=[];
  let current;
  for(let t=start;t<end;t+=step){
    if(accept(t)){
      if(!current){current=[t,t];windows.push(current)}
      current[1]=Math.min(t+step,end);
    }else current=null;
  }
  return windows;
}
export function phaseName(phase) {
  if (phase<10||phase>=350) return '新月';
  if (phase<80) return '蛾眉月';
  if (phase<100) return '上弦月';
  if (phase<170) return '盈凸月';
  if (phase<190) return '满月';
  if (phase<260) return '亏凸月';
  if (phase<280) return '下弦月';
  return '残月';
}
export function skyFor(date,siteId=defaultSite) {
  const site=observers[siteId],profile=terrain.sites[siteId].profile;
  const cross=(start,dir,alt)=>crossAt(site,start,dir,alt);
  const riseSet=(body,dir,start)=>riseSetAt(site,body,dir,start);
  const start=midnight(date);
  const dawn=cross(start,1,-18), nautical=cross(start,1,-12);
  const morning=[cross(start,1,-6),cross(start,1,-4)];
  const evening=[cross(start,-1,-4),cross(start,-1,-6)];
  const nauticalEnd=cross(start,-1,-12), dark=cross(start,-1,-18);
  const tomorrow=cross(start+day,1,-18);
  const sunrise=riseSet('Sun',1,start), sunset=riseSet('Sun',-1,start);
  const moonrise=riseSet('Moon',1,start), moonset=riseSet('Moon',-1,start);
  const afterSet=riseSet('Moon',1,sunset);
  const nightRise=afterSet && afterSet<riseSet('Sun',1,start+day) ? afterSet : null;
  const aboveAtSunset=position('Moon',sunset,site).alt>=-0.67;
  const lunarTime=new Date(start+22*hour);
  const phase=A.MoonPhase(lunarTime), fraction=A.Illumination('Moon',lunarTime).phase_fraction;
  const solar=spans(morning[1],sunrise+45*minute,t=>{
    const p=position('Sun',t,peak);
    return direct(p,0.267) && p.alt<=4;
  },minute/2);
  const lunarEnd=cross(start+day,1,-6);
  // Probe the entire observing night. A high Moon can still light the east face
  // after meridian transit. Approximate that face with a 45-degree east slope.
  const samples=new Map();
  for(let t=evening[1];t<lunarEnd;t+=minute){
    const p=position('Moon',t,peak);
    if(p.alt < -4 || p.alt > 90)continue;
    const inc=(Math.sin(p.alt*rad)+Math.cos(p.alt*rad)*Math.cos((p.az-89)*rad))/Math.SQRT2;
    if(inc<0.15)continue;
    const brightness=A.Illumination('Moon',new Date(t)).phase_fraction;
    if(brightness>=0.65 && p.alt<4 && direct(p,0.26))samples.set(t,'gold');
    if(brightness>=0.5 && p.alt>=4)samples.set(t,'silver');
  }
  const goldDusk=cross(start,-1,lunarGoldSunLimit), goldDawn=cross(start+day,1,lunarGoldSunLimit);
  const silverDusk=cross(start,-1,silverSunLimit), silverDawn=cross(start+day,1,silverSunLimit);
  const afterTwilight=(windows,dusk,dawn)=>windows.map(([a,b])=>[Math.max(a,dusk),Math.min(b,dawn)]).filter(([a,b])=>a<b);
  const lowMoon=spans(evening[1],lunarEnd,t=>samples.get(t)==='gold',minute);
  const lunarGold=afterTwilight(lowMoon,goldDusk,goldDawn);
  const goldBeforeDusk=lowMoon.length>0 && lowMoon.every(([,b])=>b<=goldDusk);
  const silver=afterTwilight(spans(evening[1],lunarEnd,t=>samples.get(t)==='silver',minute),silverDusk,silverDawn);
  const moonless=spans(dark,tomorrow,t=>position('Moon',t,site).alt < -0.85,minute);
  const az=t=>t===null?null:round(position('Moon',t,site).az);
  return {date,dawn,nautical,morning,evening,nauticalEnd,dark,tomorrow,sunrise,sunset,
    moonrise,moonset,moonAz:az(moonrise),aboveAtSunset,nightRise,nightAz:az(nightRise),
    sunVisible:visibleRise('Sun',sunrise,site,profile),moonVisible:visibleRise('Moon',moonrise,site,profile),
    phase,fraction,solar,lunarGold,silver,moonless,goldDusk,goldBeforeDusk};
}
export const lightDirection = (kind,time) => position(kind==='solar'?'Sun':'Moon',time,peak);

export const moonSearchNights=62;
// Each step checks one observing night. The browser can yield or cancel between steps.
export function* nextMoonWindows(afterDate,readSky=skyFor){
  const pending=new Set(['lunarGold','silver']);
  for(let offset=1;offset<=moonSearchNights&&pending.size;offset++){
    const date=shift(afterDate,offset);
    if(date>'2099-12-31')break; // Last year supported by the date picker.
    const night=readSky(date), found={};
    for(const kind of pending)if(night[kind].length){
      found[kind]={date,window:night[kind][0]};
      pending.delete(kind);
    }
    yield found;
  }
}
