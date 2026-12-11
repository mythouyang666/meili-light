import csv,hashlib,json,pathlib,statistics,sys
import numpy as np
from candidate import features,NAMES
ROOT=pathlib.Path(__file__).resolve().parent
def table(name):return list(csv.DictReader((ROOT/name).open(),delimiter='\t'))
def fit(x,y,reg,link):
    # Soft empirical probabilities. Nonnegative cloud-risk weights keep the physical direction.
    # Solve intercept and bounded ridge slopes by coordinate descent, on training data only.
    x=np.array(x,float); y=np.array(y,float)
    if link=='logit':
        fraction=np.clip(y/100,.01,.99)
        y=np.log(fraction/(1-fraction))
    xc=x-x.mean(axis=0); yc=y-y.mean(); beta=np.zeros(x.shape[1])
    for _ in range(1000):
        prev=beta.copy()
        for j in range(len(beta)):
            residual=yc-xc@beta+xc[:,j]*beta[j]
            beta[j]=min(0,xc[:,j]@residual/(xc[:,j]@xc[:,j]+reg))
        if max(abs(beta-prev))<1e-7:break
    return float(y.mean()-x.mean(axis=0)@beta),beta,link
def predict(x,coef):
    score=coef[0]+x@coef[1]
    if coef[2]=='logit':score=100/(1+np.exp(-np.clip(score,-40,40)))
    return np.floor(np.clip(score,1,99)+.5)
def metrics(y,p):
    return dict(n=len(p),mae_pp=round(float(np.mean(abs(y-p))),2),rmse_pp=round(float(np.mean((y-p)**2)**.5),2),
                high_agreement=round(float(np.mean((p>=70)==(y>=70))),3), high_matches=int(np.sum((p>=70)==(y>=70))), ref_high=int(np.sum(y>=70)), false_high=int(np.sum((p>=70)&(y<70))), missed_high=int(np.sum((p<70)&(y>=70))))
def main():
    refs=table('reference.tsv'); audit=[]
    fitting=sys.argv[1:]==["--fit-only"]
    if fitting:refs=[r for r in refs if r["target_date"]<="2026-11-22"]
    for ref in refs:
        d=ref['target_date'];path=ROOT/'runs'/(d+'.json')
        if not path.exists():raise SystemExit('Missing run '+d)
        batch=json.loads(path.read_text()); x=features(batch)
        audit.append([d,float(ref['percent']),x,ref['note_id']])
    dates=np.array([a[0] for a in audit]); y=np.array([a[1] for a in audit]); x=np.array([a[2] for a in audit])
    train=dates<='2026-11-22';test=~train;xt,yt=x[train],y[train]
    # Fixed, weather-driven rule prior to fitting.
    static=np.clip(99-100*x@np.array([.26,.23,.24,.13,.08,.04,.02]),1,99)
    def cv(setting):
        reg,link=setting
        result=[];folds=np.arange(len(yt))//7
        for fold in np.unique(folds):
            keep=folds!=fold
            result.extend(abs(predict(xt[~keep],fit(xt[keep],yt[keep],reg,link))-yt[~keep]))
        return np.mean(result)
    options=[(r,link) for r in (.05,.2,1.,3.,8.) for link in ('linear','logit')]
    strength,link=min(options,key=cv)
    coef=fit(xt,yt,strength,link); p=predict(x,coef)
    fingerprint=hashlib.sha256((ROOT/'candidate.py').read_bytes()).hexdigest()
    params=dict(features=list(NAMES),ridge=strength,link=link,intercept=coef[0],coefficients=coef[1].tolist(),training_n=len(yt),feature_sha256=fingerprint)
    frozen=ROOT/'calibration.json'
    if fitting:
        frozen.write_text(json.dumps(params,indent=2)+'\n')
        print('Training only',len(yt),'blocked CV MAE',round(float(cv((strength,link))),2),'pp',strength,link)
        return
    if not frozen.exists() or json.loads(frozen.read_text())!=params:raise SystemExit('Run --fit-only to record training parameters before scoring')
    median=np.full(sum(test),np.median(yt))
    scores={k:metrics(y[test],pred) for k,pred in [('candidate',p[test]),('static',static[test]),('training_median',median),
                ('previous_blogger',np.roll(y,1)[test])]}
    scores['candidate_train']=metrics(yt,p[train])
    gate=float(np.mean(abs(y[test]-p[test])))<=10 and float(np.mean((p[test]>=70)==(y[test]>=70)))>=.8
    observations={r['date']:r for r in table('observations.tsv')}
    details=[];observed={}
    for (date,target,xx,note),z,sp,istrain in zip(audit,p,static,train):
        obs=observations.get(date)
        if obs and not istrain:
            observed.setdefault(obs['source_kind'],[]).append((float(z)/100,target/100,int(obs['observed'])))
        details.append(dict(date=date,group='train' if istrain else 'test',reference=target,candidate=round(float(z),2),static=round(float(sp),2),note_id=note))
    secondary={kind:dict(n=len(vals),observed=sum(c for a,b,c in vals),candidate_brier=round(statistics.mean((a-c)**2 for a,b,c in vals),4),blogger_brier=round(statistics.mean((b-c)**2 for a,b,c in vals),4)) for kind,vals in observed.items()}
    result=dict(features=NAMES,ridge=strength,link=link,intercept=coef[0],coefficients=coef[1].tolist(),scores=scores,secondary=secondary,release=bool(gate),dates=details)
    (ROOT/'results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps({k:result[k] for k in ('scores','secondary','release')},ensure_ascii=False,indent=2))
if __name__=='__main__':main()
