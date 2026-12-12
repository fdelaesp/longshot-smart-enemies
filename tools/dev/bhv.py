import re,sys,collections
for d in sys.argv[1:]:
    c=collections.Counter(); a=collections.Counter(); n=0
    for l in open(d+'/game-log.txt',encoding='utf-8',errors='replace'):
        for m in re.finditer(r'Enemy_MiddleBoss_DarkLink:[^|]*?bhv=([^,]*),anim=([^ |]*)',l):
            n+=1; c[m.group(1)]+=1; an=re.findall(r'"name":"([^"]+)"',m.group(2)); a[an[0] if an else '?']+=1
    print(d.split('/')[-1],'samples',n); print(' bhv',c.most_common(8)); print(' anim',a.most_common(12))
