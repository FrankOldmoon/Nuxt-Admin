// Run with a dedicated test account. Reading and lab progress may be recorded.
// No answer submission. The second TTS check deliberately simulates HTTP 503.
const {chromium}=require('@playwright/test')
const assert=require('node:assert/strict')
const base=process.env.BASE_URL||'http://127.0.0.1:3000'
async function main(){
 const browser=await chromium.launch()
 try{
 const p=await browser.newPage({viewport:{width:1440,height:900}})
 p.setDefaultTimeout(90000)
 await p.goto(base+'/login',{waitUntil:'domcontentloaded'})
 await p.locator('button[type=submit]:enabled').waitFor()
 await p.locator('input[name=identifier]').fill(process.env.TEST_USER||'test24')
 await p.locator('input[type=password]').fill(process.env.TEST_PASSWORD||'Test@123')
 await p.locator('button[type=submit]').click()
 await p.waitForURL(u=>!u.pathname.includes('/login'))
 for(const pair of process.argv.slice(2)){
  const s=(await (await fetch(base+'/api/doc/doc/'+pair)).json()).section
  const blocks=s.content.content
  const at=type=>String(1+blocks.findIndex(n=>n.content[1].type===type))
  await p.goto(base+'/doc/'+pair,{waitUntil:'domcontentloaded'})
  await p.locator('article button[aria-label="Switch reading mode"]:enabled').waitFor()
  const d=p.locator('.lesson-deck[open]'),j=d.getByLabel('Jump to page')
  await p.locator('article .deck-entry').getByRole('button',{name:'Present',exact:true}).click()
  await j.selectOption(at('image'))
  const response=p.waitForResponse(r=>r.url().endsWith('/api/tts'))
  await d.getByRole('button',{name:'Play',exact:true}).click()
  const status=(await response).status()
  await d.locator('.coach-box').waitFor()
  console.log(pair,'poster TTS',status,await d.locator('.caption').innerText())
  await d.getByRole('button',{name:'Pause',exact:true}).click()
  await d.locator('.sheet').click()
  await p.keyboard.press('Escape')
  await d.locator('dialog').waitFor({state:'hidden'})
  assert.equal(await j.inputValue(),at('image'))
  await j.selectOption(at('igclassWidget'))
  await p.route('**/api/tts',r=>r.fulfill({status:503}))
  await d.getByRole('button',{name:'Play',exact:true}).click()
  await d.getByText(/Captions only/).first().waitFor()
  await d.locator('.caption').filter({hasText:'Your turn'}).waitFor()
  assert.equal(await j.inputValue(),at('igclassWidget'))
  await d.locator('.gx-lab button').nth(1).click()
  assert.equal(await j.inputValue(),at('igclassWidget'))
  await d.getByRole('button',{name:'Continue',exact:true}).click()
  assert.equal(Number(await j.inputValue()),Number(at('igclassWidget'))+1)
  await d.getByLabel('Close presentation').click()
  await p.unroute('**/api/tts')
  console.log(pair,'pause, zoom, captions, lab wait, continue OK')
 }
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
