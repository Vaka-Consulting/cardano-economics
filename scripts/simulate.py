"""Produce a reproducible review fixture from local monthly network totals."""
import datetime as dt, random, math, json
from pathlib import Path
rng=random.Random(677)
history=json.loads(Path('docs/history.js').read_text().split('=',1)[1].strip().rstrip(';'))
start=dt.datetime(2020,8,13,21,44,51)
life=[];weights=[];epochs=[]
def poisson(lam):
    if lam>25:return max(0,round(rng.gauss(lam,math.sqrt(lam))))
    cut=math.exp(-lam);n=0;x=rng.random()
    while x>cut:n+=1;x*=rng.random()
    return n
for epoch in range(211,677):
    month=(start+dt.timedelta(days=5*(epoch-211))).strftime('%Y-%m')
    target=round(650+2040*(1-math.exp(-(epoch-211)/79)))
    count=sum(a<=epoch<b for a,b in life)
    for _ in range(max(0,target-count)):
        life.append([epoch,epoch+18+round(rng.expovariate(1/430))])
        weights.append(10**rng.uniform(-5,0))
    active=[i for i,(a,b) in enumerate(life) if a<=epoch<b]
    for i in active:weights[i]=min(1,max(.00001,weights[i]*rng.uniform(.94,1.06)))
    total=sum(weights[i] for i in active)
    pairs=[]
    for i in active:
        blocks=poisson(weights[i]*21600/total)
        if blocks:pairs.extend([i,blocks])
    end=(start+dt.timedelta(days=5*(epoch-210))).strftime('%Y-%m')
    epochs.append([epoch,end,round(history[month]['r']),pairs])
payload=dict(life=life,epochs=epochs)
Path('docs/simulation.js').write_text('const fixture='+json.dumps(payload,separators=(',',':'))+';\n')
print(len(life),epochs[-1][:3],len(epochs[-1][-1])//2)
