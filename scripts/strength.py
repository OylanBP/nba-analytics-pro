"""Model v7.5. Forecast with pregame schedule and strength-adjusted scoring margins."""
import math
from collections import defaultdict, deque
from datetime import date
from itertools import groupby
from chronological import folds, losses, block_intervals

FEATURES = ['home', 'adjusted_margin', 'elo_gap', 'last10_margin_gap', 'back_to_back_gap',
            'games_7d_gap', 'rest_gap']
VERSION = 'margin75-1'


def vectors(games, rows):
    """No same-day score is available while building that day's predictors."""
    by_id = {str(g['id']): g for g in games}
    if len(by_id) != len(games):
        raise ValueError('Duplicate game IDs')
    rating = defaultdict(float)
    recent = defaultdict(lambda: deque(maxlen=10))
    previous = None
    output = {}
    for day, group in groupby(sorted(rows, key=lambda r: (r['date'], r['id'])), lambda x:x['date']):
        batch = list(group)
        if previous is not None and batch[0]['season'] != previous:
            for t in rating:
                rating[t] *= .60
            recent.clear()
        previous = batch[0]['season']
        today = date.fromisoformat(day)
        updates = defaultdict(float)
        for r in batch:
            h, a = r['home_team'], r['away_team']
            hr, ar = r['home_rest_days'], r['away_rest_days']
            def load(team):
                return sum(0 < (today-d).days <= 7 for d in recent[team])
            output[r['id']] = [1., (rating[h]-rating[a])/10, (r['home_elo']-r['away_elo'])/200,
                (r['home_last10_margin']-r['away_last10_margin'])/15,
                int(ar == 0)-int(hr == 0), (load(a)-load(h))/3, (min(hr,3)-min(ar,3))/3]
            if 'home_win' not in r:
                continue
            g = by_id[r['id']]
            margin = max(-25, min(25, g['h'] - g['a']))
            residual = margin - (2.5 + rating[h] - rating[a])
            updates[h] += .055 * residual
            updates[a] -= .055 * residual
        for team, delta in updates.items():
            rating[team] += delta
            recent[team].append(today)
    return output


def logistic(w, x):
    return 1/(1+math.exp(-max(-30,min(30,sum(a*b for a,b in zip(w,x))))))


def fit(rows, vectors):
    samples = [(vectors[r['id']], r['home_win']) for r in rows]
    w = [0.] * len(samples[0][0])
    for _ in range(160):
        grad = [0.] * len(w)
        for x, y in samples:
            err = logistic(w,x)-y
            for i,v in enumerate(x):
                grad[i] += err*v
        for i in range(len(w)):
            w[i] -= .6*(grad[i]/len(samples)+(.012*w[i] if i else 0))
    return w


def mix(elo, weights, vector):
    return .4*elo+.6*logistic(weights,vector)


def score(points, j):
    values = [losses(p[j],p[1]) for p in points]
    return dict(n=len(points), correct=int(sum(t[2] for t in values)),
                **{k:round(sum(t[i] for t in values)/len(points),6)
                   for i,k in enumerate(['brier','log_loss','accuracy'])})


def qualifies(old,new):
    return (old['n']==new['n'] and new['n']>=600 and new['correct']>old['correct']
            and new['brier']<old['brier'] and new['log_loss']<old['log_loss'])


EXTRA = ['attack10','defense10','venue_margin','top3_points_share','box_coverage']
NAMES = ('margin','logistic','xgb','lgb','ensemble')


def advanced(games, rows, xs, boxes):
    by_id = {str(g['id']):g for g in games}
    history = defaultdict(lambda:deque(maxlen=10))
    venue = defaultdict(list)
    out = {}
    def profile(team, home):
        h = history[team]
        v = venue[team,home]
        shares = [s for _,_,s in h if s is not None]
        return [sum(x-112 for x,_,_ in h)/(10*(len(h)+4))] + [
            sum(112-y for _,y,_ in h)/(10*(len(h)+4)),
            sum(v)/(15*(len(v)+8)),
            sum(s-.55 for s in shares)/(len(shares)+3),len(shares)/10]
    for day, group in groupby(sorted(rows,key=lambda r:r['date']),lambda r:r['date']):
        batch=list(group)
        for r in batch:
            h,a = [(r['season'],r[t+'_team']) for t in ('home','away')]
            out[r['id']]=xs[r['id']]+[x-y for x,y in zip(profile(h,True),profile(a,False))]
        for r in batch:
            if 'home_win' not in r:
                continue
            g=by_id[r['id']]
            for side,x,y in [('home','h','a'),('away','a','h')]:
                team=(r['season'],r[side+'_team'])
                players=boxes.get(r['id'],{}).get(str(g[side]),{})
                top=sorted(players.values(),reverse=True)[:3]
                share=sum(p for m,p in top)/g[x] if len(top)==3 and g[x] else None
                history[team].append((g[x],g[y],share))
                venue[team,side=='home'].append(g[x]-g[y])
    return out


def tree(node, xgb):
    if xgb:
        if 'leaf' in node:
            return node['leaf']
        children={c['nodeid']:c for c in node['children']}
        return [int(node['split'][1:]),node['split_condition'],
                tree(children[node['yes']],True),tree(children[node['no']],True)]
    if 'leaf_value' in node:
        return node['leaf_value']
    return [node['split_feature'],node['threshold'],tree(node['left_child'],False),tree(node['right_child'],False)]


def forest(trees,x,xgb):
    from ctypes import c_float
    total=0.
    for node in trees:
        while isinstance(node,list):
            i,t,left,right=node
            go_left=c_float(x[i]).value<c_float(t).value if xgb else x[i]<=t
            node=left if go_left else right
        total+=node
    return logistic([total],[1])


def train(rows,xs,ax,check):
    import json
    import numpy as np
    from xgboost import XGBClassifier
    from lightgbm import LGBMClassifier
    X=np.array([ax[r['id']] for r in rows])
    y=np.array([r['home_win'] for r in rows],dtype=int)
    options=dict(n_estimators=45,max_depth=2,learning_rate=.05,n_jobs=1,random_state=75)
    a=XGBClassifier(**options,base_score=.5,min_child_weight=10).fit(X,y).get_booster()
    b=LGBMClassifier(**options,verbosity=-1,num_leaves=4,min_child_samples=40).fit(X,y).booster_
    models=dict(margin=fit(rows,xs),logistic=fit(rows,ax),
                xgb=[tree(json.loads(t),True) for t in a.get_dump(dump_format='json')],
                lgb=[tree(t['tree_structure'],False) for t in b.dump_model()['tree_info']])
    # Export only numbers and splits. Verify the standard-library inference path.
    Z=np.array([ax[r['id']] for r in check])
    for name,expected in [('xgb',a.inplace_predict(Z)),('lgb',b.predict(Z,num_threads=1))]:
        actual=[forest(models[name],x,name=='xgb') for x in Z]
        if not np.allclose(expected,actual,rtol=0,atol=1e-6):
            raise ValueError('Tree export mismatch: '+name)
    return models


def scale(p,power):
    return p**power/(p**power+(1-p)**power)


def calibrate(prior):
    if len(prior)<200:
        return 1.
    return min([1.,.85,1.15,.75,1.3],key=lambda t:sum(losses(scale(p,t),y)[1] for p,y in prior))


def predict(models,p,x,z,power):
    values=dict(margin=mix(p,models['margin'],x),logistic=logistic(models['logistic'],z),
                xgb=forest(models['xgb'],z,True),lgb=forest(models['lgb'],z,False))
    raw=(p+values['logistic']+values['xgb']+values['lgb'])/4
    values['ensemble']=scale(raw,power)
    return values,raw


def select(old,scores):
    eligible=[k for k in NAMES if qualifies(old,scores[k])]
    return min(eligible or NAMES,key=lambda k:(-scores[k]['correct'],scores[k]['log_loss'],scores[k]['brier']))


def compare(games,rows,reference):
    from player_roles import load_boxes
    ordered=sorted(rows,key=lambda r:(r['date'],r['id']))
    xs=vectors(games,ordered)
    ax=advanced(games,ordered,xs,load_boxes())
    points={k:[] for k in NAMES}
    prior=[]
    splits=[]
    adaptive=[]
    for train_rows,test in folds(ordered,lambda r:r['date']):
        models=train(train_rows,xs,ax,test)
        power=calibrate(prior)
        choice=None
        if len(prior)>=600:
            scores={k:score(v,3) for k,v in points.items()}
            base=score(points['margin'],2)
            best=select(base,scores)
            if qualifies(base,scores[best]):
                choice=best
        for r in test:
            key=r['id']
            p=reference[key]
            values,raw=predict(models,p,xs[key],ax[key],power)
            prior.append((raw,r['home_win']))
            for k,v in values.items():
                points[k].append((r['date'],r['home_win'],p,v))
            adaptive.append((r['date'],r['home_win'],p,values.get(choice,p)))
        splits.append(dict(start=test[0]['date'],end=test[-1]['date'],power=power,choice=choice,
                           old=score(adaptive[-len(test):],2),
                           scores={k:score(v[-len(test):],3) for k,v in points.items()}))
    if len(prior)!=len(reference):
        raise ValueError('Unpaired reference forecasts')
    old=score(adaptive,2)
    scores={k:score(v,3) for k,v in points.items()}
    winner=select(old,scores)
    points=points[winner]
    new=scores[winner]
    intervals=block_intervals(points)
    calibration=[]
    for lo in [50,60,70,80,90]:
        group=[(max(p,1-p),int((p>=.5)==bool(y))) for _,y,_,p in points
               if lo <= max(p,1-p)*100 < lo+10]
        if group:
            calibration.append(dict(lo=lo,n=len(group),expected=round(sum(x for x,_ in group)/len(group),5),
                                    correct=sum(y for _,y in group)))
    return dict(version=VERSION,features=FEATURES+EXTRA,weights=train(ordered,xs,ax,ordered),
                old=old,new=new,winner=winner,scores=scores,power=calibrate(prior),adaptive=score(adaptive,3),
                passed=qualifies(old,new),uncertainty=intervals,calibration=calibration,splits=splits)


def valid(report):
    try:
        v=report['strength']
        w=v['weights']
        return (v['features']==FEATURES+EXTRA and v['version']==VERSION
                and len(w['margin'])==len(FEATURES) and len(w['logistic'])==len(v['features'])
                and all(math.isfinite(x) for x in w['margin']+w['logistic'])
                and v['winner']==select(v['old'],v['scores']) and v['new']==v['scores'][v['winner']]
                and all(v['scores'][k]['n']==v['old']['n'] for k in NAMES)
                and all(len(w[k])==45 for k in ('xgb','lgb')) and .75<=v['power']<=1.3
                and v['old']['n']==v['new']['n']==report['unique_test_games']
                and all(v['old'][k]==report['models']['enhanced'][k] for k in ('accuracy','brier','log_loss'))
                and v['passed'] is qualifies(v['old'],v['new']))
    except (ValueError,TypeError,KeyError,OverflowError):
        return False


def degraded(ledger,winner):
    rows=sorted((r for r in ledger.values() if not r.get('void') and r.get('candidate')==winner
                 and r.get('result') in (0,1)),key=lambda r:r['date'])[-60:]
    if len(rows)<60:
        return False
    points=[(r['date'],r['result'],r['elo_home'],r['strength_home']) for r in rows]
    old,new=score(points,2),score(points,3)
    return new['brier']>old['brier'] and new['log_loss']>old['log_loss']
