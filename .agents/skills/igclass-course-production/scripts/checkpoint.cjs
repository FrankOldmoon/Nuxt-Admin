const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { spawnSync } = require('node:child_process')

function digest(value) {
  return createHash('sha256').update(Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex')
}
function save(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive:true })
  const temp = file + '.' + process.pid + '.tmp'
  fs.writeFileSync(temp, typeof value === 'string' ? value : JSON.stringify(value,null,2)+'\n')
  fs.renameSync(temp,file)
}
// Only fixed read-only probes selected by the orchestrator run here.
function probe(dir, key, input, args, {refresh=false, timeout=60000, retries=1}={}) {
  const file = path.join(dir,key+'.json')
  const fingerprint = digest(input)
  const last = fs.existsSync(file) && JSON.parse(fs.readFileSync(file))
  if (!refresh && last?.fingerprint===fingerprint && last.state==='Passed' && last.log && fs.existsSync(last.log)
      && digest(fs.readFileSync(last.log))===last.logDigest) return {...last,cached:true}
  const log=path.join(dir,key+'.log')
  let result
  for(let i=0;i<=retries;i++){
    result={key, fingerprint, args, state:'Running', attempt:i+1, started:new Date().toISOString()}
    save(file,result)
    const r=spawnSync(process.execPath,args,{timeout,killSignal:'SIGKILL',encoding:'utf8',maxBuffer:4*1024*1024})
    const text=[r.stdout,r.stderr,r.error?.message].filter(Boolean).join('\n')
    const transient = Boolean(r.error || r.signal || /ECONNREFUSED|ECONNRESET|fetch failed|ETIMEDOUT/.test(text))
    save(log,text)
    Object.assign(result,{state:transient?'Blocked':r.status===0?'Passed':'Failed',exit:r.status,log,
      logDigest:digest(Buffer.from(text)),finished:new Date().toISOString()})
    save(file,result)
    if(!transient)break
    if(i<retries)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,350)
  }
  return result
}
module.exports={probe,digest,save}
