import re,sys,collections
IDLE={"DarkWait","LockOnWait","Wait"}
for d in sys.argv[1:]:
    L=open(d+'/game-log.txt',encoding='utf-8',errors='replace').read().splitlines()
    smp=[re.search(r'dark sample ([\d.]+)m spd=([\d.]+) bhv=(\S+) anim=(\S+)',l) for l in L]; smp=[m for m in smp if m]
    idle=sum(1 for m in smp if m.group(4) in IDLE or float(m.group(2))<0.05 and m.group(4) in IDLE)
    top=collections.Counter(m.group(3) for m in smp).most_common(1)
    tries=[re.search(r'dark try (\d+) at ([\d.]+)m',l) for l in L]; tries=[m for m in tries if m]
    win=collections.Counter(); per=collections.defaultdict(set)
    for l in L:
        m=re.search(r'dark watch (\d+) .*anim=(\S+)',l)
        if m: per[m.group(1)].add(m.group(2))
    for k,v in per.items():
        for a in v: win[a]+=1
    ctr=sum(1 for v in per.values() if v & {"BackFlip","Parry","ParryAttack"} or any(('Flip' in a or 'Parry' in a or 'Repel' in a) for a in v))
    print(d.split('/')[-1], f"samples={len(smp)} idle={idle} ({100*idle//max(1,len(smp))}%) topbhv={top} tries={len(tries)} dist={[m.group(2) for m in tries][:8]}",
          f"linkHitsHim={sum('hit Enemy_MiddleBoss_DarkLink' in l for l in L)} hisHitsOnLink={sum('Link hit by Enemy_MiddleBoss_DarkLink' in l for l in L)} counterWindows={ctr}/{len(per)}")
    print('  anims after tries:', win.most_common(12))
