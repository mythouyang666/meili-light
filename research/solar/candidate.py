"""Meteorological features available before sunrise. Percent cloud values, m visibility."""
import math, statistics
MODELS=('ecmwf_ifs','icon_global')
NAMES=('mid','high','low','fog','rain','inertia','trend')
def clip(x,lo=0,hi=1):
    return min(hi,max(lo,x))
def cloud_risk(cover,threshold):
    return clip(.5+(cover-threshold)/70)
def ray_range(altitude,top):
    # Straight ray in an effective-radius atmosphere. Distances and heights in km.
    r=8500.; h=6.740; a=math.radians(altitude)
    t=-(r+h)*math.sin(a)+math.sqrt(((r+h)*math.sin(a))**2+(top-h)*(2*r+top+h))
    return r*math.atan2(t*math.cos(a),r+h+t*math.sin(a))
def value(row,key,model,seconds):
    h=row['hourly']; t=h['time']; arr=h[key+'_'+model]
    x=(seconds-t[0])/3600; i=math.floor(x); j=math.ceil(x)
    if i<0 or j>=len(t) or arr[j] is None:return None
    if key=='precipitation':return arr[j]  # Accumulation over the preceding hour.
    if arr[i] is None:return None
    return arr[i]+(arr[j]-arr[i])*(x-i)
def required(values):
    if not values or any(v is None for v in values):raise ValueError('missing cloud field')
    return statistics.mean(values)
def features(batch):
    rows={r['name']:r for r in batch['samples']}
    centre=batch['sky']['centre']/1000
    if not batch['sky']['lit']:raise ValueError('main peak is shaded at the reference instant')
    near=[n for n in rows if n.startswith('near')]
    ring=[n for n in rows if n.startswith('ring')]+['deck','peak']
    path=[n for n in rows if n.startswith('path')]
    def by_model(m):
        def v(name,key,delta=0):
            return value(rows[name],key,m,centre+delta*3600)
        # These are area-quadrature points; samples in one NWP cell are correlated.
        def low(delta):
            weights=[1.2 if int(n[4:].split('_')[0])<=10 else (1 if n.startswith('near15') else .8) for n in near]
            return sum(w*required([v(n,'cloud_cover_low',delta)]) for n,w in zip(near,weights))/sum(weights)
        def mid(delta):
            return .5*required([v('peak','cloud_cover_mid',delta)])+.5*required([v(n,'cloud_cover_mid',delta) for n in ring])
        def high(delta):
            cover={n:required([v(n,'cloud_cover_high',delta)]) for n in path}
            # Marginalise unknown cloud tops and solar elevation across the golden interval.
            masks=[]
            for top in (8,10,12,14):
                for angle in (-.5,.25,1):
                    selected=[c for n,c in cover.items() if int(n[4:])<=ray_range(angle,top)]
                    selected.extend(v(n,'cloud_cover_high',delta) for n in ('peak','deck'))
                    if selected:masks.append(.6*max(selected)+.4*statistics.mean(selected))
            return required(masks)
        l2,l1,l0=(low(i) for i in (-2,-1,0))
        m2,m1,m0,mplus=(mid(i) for i in (-2,-1,0,1))
        h2,h0=high(-2),high(0)
        # An isolated plunge in low-cloud cover carries more risk than sustained clearing.
        inertia=clip((l1-l0-max(0,l2-l1)-10)/50)*clip(l1/60)
        # Negative mid-cloud curvature and sustained clearing reduce cloud risk.
        falling=clip((m2-m0)/20)*clip((m1-m0)/20)
        acceleration=clip(-(m0-2*m1+m2)/25) if m0<m1 else 0
        sustained=clip((l2-l1)/15)*clip((l1-l0)/15)
        high_clearing=clip((h2-h0)/50)
        rebound=clip((mplus-m0)/40)
        shear=[]
        if m=='icon_global':
            for n in ['peak','deck',*near,*ring[:3]]:
                pressure=v(n,'surface_pressure')
                if pressure is None or pressure<700:continue
                vectors=[]
                for level in (700,600):
                    speed=v(n,f'wind_speed_{level}hPa')
                    direction=v(n,f'wind_direction_{level}hPa')
                    if speed is None or direction is None:break
                    angle=math.radians(direction)
                    vectors.append((speed*math.sin(angle),speed*math.cos(angle)))
                if len(vectors)==2:shear.append(math.dist(*vectors))
        # Shear is only supporting evidence for diagnosed clearing. Below-ground winds are excluded.
        shear_support=clip(statistics.mean(shear)/10) if shear else 0
        trend=clip(.5+.35*rebound-.2*falling-.15*acceleration-.15*high_clearing-.1*shear_support*falling)
        rain=required([v('deck','precipitation'),v('peak','precipitation')])
        return [cloud_risk(m0,60),cloud_risk(h0,50),clip((l0*.65+max(l0,v('deck','cloud_cover_low'))*.35-10*sustained)/100),clip(rain/.4),inertia,trend]
    ec,icon=map(by_model,MODELS)
    mix=[.6*a+.4*b for a,b in zip(ec,icon)]
    vis=value(rows['deck'],'visibility',MODELS[0],centre)
    if vis is None:raise ValueError('missing deck visibility')
    local_vis=[value(rows[n],'visibility',MODELS[0],centre) for n in near]
    valid_vis=[v for v in local_vis if v is not None]
    if not valid_vis:raise ValueError('missing near-field visibility')
    poor_fraction=sum(v<5000 for v in valid_vis)/len(valid_vis)
    mix.insert(3,.7*clip(1-vis/18700)+.3*clip(poor_fraction/.4))
    return mix
