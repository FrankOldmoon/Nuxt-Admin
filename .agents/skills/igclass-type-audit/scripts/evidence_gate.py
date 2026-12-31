"""Shared gate for Markdown and DB publication. No inference from the grade key."""
import json,re
from pathlib import Path
from functools import lru_cache

@lru_cache(None)
def read(file):
    return json.loads(Path(file).read_text())

def validate(data,root):
    def need(ok, reason):
        if not ok:
            raise ValueError(f'{code}: {reason}')
    deps=data['dependencies']
    for code,it in data['items'].items():
        checks=it.get('checks',{})
        for name,c in checks.items():
            if c.get('status')=='pass':
                need(not re.search('未测|未运行|超时|未生成|未验证|undefined|NaN|未查证',c.get('evidence','')),name+' 缺实测证据，请改 pending')
        if data['type']!='select' or not any(c.get('status')=='pass' for c in checks.values()):
            continue
        refs=data.get('selectEvidence',{})
        def evidence(key):
            path=refs.get(key)
            need(path in deps,key+' 未绑定依赖')
            rows=read(root/path)
            need(code in rows,key+' 缺该题')
            return rows[code]
        src=evidence('source')
        matrix=evidence('matrix')
        ui=evidence('browser')
        review=evidence('review')
        api=evidence('api')
        def verify(key,ok):
            if checks.get(key,{}).get('status')=='pass':
                need(ok,key+' 与原始证据矛盾，实测不符改 fail，缺测改 pending')
        verify('source',all(src[k][0] in deps and src[k][1]['page']>0 for k in ('qp','ms')))
        verify('marks',src['marks']==it['marks']==matrix['marks']==review['marks'])
        verify('metadata',src['syllabus']==review['syllabus'] and review['skill'].startswith(src['syllabus']+'.'))
        verify('structure',src['slots']==matrix['slots'] and ui['desktop']['count']==ui['touch']['count']==len(src['slots']) and review['mapping'])
        cases=matrix['cases']
        need(len(set(c['id'] for c in cases))==len(cases),'重复用例 ID')
        verify('positive',any(c['expected']==c['actual']==it['marks'] for c in cases))
        verify('negative',any(c['kind']=='full' and c['expected']==c['actual']==0 for c in cases))
        verify('blank',any(c['kind']=='empty' and c['actual']==0 for c in cases))
        verify('variants',len({tuple(c['answer']) for c in cases if c['kind'] in ('full','blank')})==(len(src['options'])+1)**len(src['slots'])
               and not (len(src['correct'])>len(src['slots']) and '无额外' in checks.get('variants',{}).get('evidence','')))
        verify('rubric',matrix['rule']==src['rule'] and all(c['expected']==c['actual'] for c in cases))
        verify('api',api and {0,it['marks']}<=set(x['expected'] for x in api) and all(
            x['status']==200 and x['recorded'] is False and x['correct']==(x['expected']==it['marks'])
            and x['rate']*it['marks']==x['expected']==cases[x['id']]['expected'] and x['answer']==cases[x['id']]['answer'] for x in api))
        for key,pointer in [('desktop','mouse'),('touch','touch')]:
            verify(key,ui[key]['pointer']==pointer and ui[key]['submitted'] and not ui[key]['overflow'])
        verify('answerDisplay',all(ui[k]['display'] for k in ('desktop','touch','show')) and ui['show']['matches'])
        verify('preview',ui.get('preview'))
        if checks.get('preview',{}).get('status')=='na':
            need(not it['label'],'复合题不得跳过预览')
        verify('explanation',review['reason'] and review['steps'] in range(2,7))
        verify('human',review['finding'] and review['finding'] in checks.get('human',{}).get('evidence',''))
