"""Apply the fitted next-morning model to an actual archived issue. Output is a local trial."""
import argparse, datetime as dt, json, math, pathlib, subprocess
from candidate import features
from fetch_history import fetch, HERE, CACHE

def estimate(batch,calibration):
    x=features(batch)
    score=calibration['intercept']+sum(w*v for w,v in zip(calibration['coefficients'],x,strict=True))
    if calibration['link']=='logit':score=100/(1+math.exp(-max(-40,min(40,score))))
    return math.floor(max(1,min(99,score))+.5)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('date',type=dt.date.fromisoformat,help='Beijing observing date, YYYY-MM-DD')
    date=parser.parse_args().date.isoformat()
    cal=json.loads((HERE/'results.json').read_text())
    file=CACHE/(date+'.json')
    if not file.exists():
        CACHE.mkdir(exist_ok=True)
        sky=json.loads(subprocess.check_output(['node',str(HERE/'geometry.mjs'),date],text=True))
        fetch(sky)
    data=json.loads(file.read_text())
    print(json.dumps(dict(date=date,runUTC=data['run_utc'],referenceProbabilityPercent=estimate(data,cal),
                          passedHoldout=cal['release'],models=data['models']),ensure_ascii=False))
