export const defaultSite='feilaisi';
export const summit={lat:28.438631,lon:98.684911,height:6740};
const rad=Math.PI/180;
function direction(from,to){
  const a=from.lat*rad,b=to.lat*rad,d=(to.lon-from.lon)*rad;
  return (Math.atan2(Math.sin(d)*Math.cos(b),Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(d))/rad+360)%360;
}
function viewpoint(id,name,lat,lon,osm){
  const point={id,name,lat,lon,osm};
  const h=Math.sin((summit.lat-lat)*rad/2)**2+Math.cos(lat*rad)*Math.cos(summit.lat*rad)*Math.sin((summit.lon-lon)*rad/2)**2;
  return {...point,distanceKm:2*6371*Math.asin(Math.sqrt(h)),bearing:direction(point,summit),fromPeak:direction(summit,point)};
}
export const viewpoints={
  feilaisi:viewpoint('feilaisi','飞来寺',28.4412,98.87618,3154070663),
  wunongding:viewpoint('wunongding','雾浓顶',28.45011,98.911,551208116)
};
export const snapshotBase=id=>id===defaultSite?'forecast':'forecast-'+id;

// Follow the great circle used for the deck-to-summit bearing and distance.
export function sightPoint(id,fraction){
  const s=viewpoints[id];
  if(fraction===0)return {lat:s.lat,lon:s.lon};
  if(fraction===1)return {lat:summit.lat,lon:summit.lon};
  const a=s.lat*rad,b=s.bearing*rad,d=s.distanceKm*fraction/6371;
  const lat=Math.asin(Math.sin(a)*Math.cos(d)+Math.cos(a)*Math.sin(d)*Math.cos(b));
  const lon=s.lon*rad+Math.atan2(Math.sin(b)*Math.sin(d)*Math.cos(a),Math.cos(d)-Math.sin(a)*Math.sin(lat));
  return {lat:lat/rad,lon:lon/rad};
}
