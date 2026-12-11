"""Archive only the hours needed at sunrise; one immutable, pre-event run per date."""
import csv, datetime as dt, json, math, pathlib, subprocess, sys, time, urllib.parse
from concurrent.futures import ThreadPoolExecutor
HERE=pathlib.Path(__file__).resolve().parent
CACHE=HERE/'runs'
MODELS=('ecmwf_ifs','icon_global')
FIELDS=('cloud_cover_low','cloud_cover_mid','cloud_cover_high','visibility','precipitation','surface_pressure','wind_speed_700hPa','wind_direction_700hPa','wind_speed_600hPa','wind_direction_600hPa')
def point(lat,lon,az,distance):
    a,b,c=map(math.radians,(lat,lon,az)); d=distance/6371
    lat2=math.asin(math.sin(a)*math.cos(d)+math.cos(a)*math.sin(d)*math.cos(c))
    lon2=b+math.atan2(math.sin(c)*math.sin(d)*math.cos(a),math.cos(d)-math.sin(a)*math.sin(lat2))
    return round(math.degrees(lat2),4),round(math.degrees(lon2),4)
def layout(az):
    lat,lon=28.438631,98.684911
    rows=[('peak',lat,lon),('deck',28.4412,98.87618)]
    for distance in (5,10,15,20):
        for offset in (-24,0,24):
            rows.append((f'near{distance}_{offset}',*point(lat,lon,89+offset,distance)))
    for direction in (0,180,270):
        rows.append((f'ring{direction}',*point(lat,lon,direction,18)))
    for distance in (45,95,146,210,275,330,382):
        rows.append((f'path{distance}',*point(lat,lon,az,distance)))
    return rows
def fetch(sky):
    target=sky['date']; file=CACHE/(target+'.json')
    if file.exists():return
    date=dt.date.fromisoformat(target); run=(date-dt.timedelta(days=1)).isoformat()+'T00:00'
    points=layout(sky['az'])
    args=dict(latitude=','.join(str(p[1]) for p in points),longitude=','.join(str(p[2]) for p in points),hourly=','.join(FIELDS),models=','.join(MODELS),run=run,timeformat='unixtime',cell_selection='nearest',elevation=','.join(['nan']*len(points)),wind_speed_unit='ms')
    url='https://single-runs-api.open-meteo.com/v1/forecast?'+urllib.parse.urlencode(args)
    for attempt in range(4):
        res=subprocess.run(['/usr/bin/curl','-sS','--compressed','--max-time','150','-w','\n%{http_code}',url],capture_output=True,text=True)
        raw,_,status=res.stdout.rpartition('\n')
        if status=='200':
            try:
                if res.returncode:raise ValueError(res.stderr[:90])
                data=json.loads(raw)
                if not isinstance(data,list) or len(data)!=len(points):raise ValueError('incomplete coordinates')
                break
            except ValueError as e:
                print(target,'retry incomplete response',str(e)[:90],flush=True)
                time.sleep(2*(attempt+1));continue
        if status=='429' and 'daily' in raw.lower():raise RuntimeError(raw[:300])
        if status=='429' or status in ('000','502','503','504'):
            time.sleep((65 if status=='429' else 4)*(attempt+1));continue
        raise RuntimeError(f'{target} {status} {raw[:220]}')
    else:raise RuntimeError(f'{target} {status} {res.stderr[:120]}')
    centre=sky['centre']/1000
    result=[]
    for (name,lat,lon),row in zip(points,data):
        hour=row['hourly'];indices=[i for i,t in enumerate(hour['time']) if -4*3600 <= t-centre <= 3*3600]
        assert len(indices)>=6 and abs(row['latitude']-lat)<0.3 and abs(row['longitude']-lon)<0.3
        result.append({'name':name,'lat':row['latitude'],'lon':row['longitude'],'hourly':{k:[v[i] for i in indices] for k,v in hour.items()}})
    packed={'sky':sky,'run_utc':run,'models':MODELS,'samples':result}
    temp=file.with_suffix('.tmp');temp.write_text(json.dumps(packed,separators=(',',':')));temp.replace(file)
    print(target,'ok',flush=True)
if __name__=='__main__':
    CACHE.mkdir(exist_ok=True)
    dates=sys.argv[1:] or [r['target_date'] for name in ('reference.tsv','external.tsv','external-wet.tsv') for r in csv.DictReader((HERE/name).open(),delimiter='\t')]
    out=subprocess.check_output(['node',str(HERE/'geometry.mjs'),*dates],text=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(fetch,map(json.loads,out.splitlines())))
