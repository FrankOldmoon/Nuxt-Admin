const { quizError } = require('../../igclass-course-production/scripts/quiz.cjs')
// Guest-only smoke test. Start the final quiz and visit the last item without submitting.
const {chromium}=require('@playwright/test')
const assert=require('node:assert/strict')
const base=process.env.BASE_URL || 'http://127.0.0.1:3000'
async function main(){
 const b=await chromium.launch()
 try {
  for(const pair of process.argv.slice(2)){
   const {section}=await (await fetch(base+'/api/doc/doc/'+pair)).json()
   const pages=section.content.content
   const quiz=pages.flatMap(n=>n.content).filter(n=>n.type==='igcseQuiz')
   assert.equal(quiz.length,1)
   assert.equal(pages.at(-1).content.at(-1).type,'igcseQuiz')
   const codes=quiz[0].attrs.questions.map(q=>q.code)
   assert.equal(quizError(codes),null,pair+" "+quizError(codes))
   const p=await b.newPage({viewport:{width:1440,height:900}})
   p.setDefaultTimeout(60000)
   await p.goto(base+'/doc/'+pair,{waitUntil:'domcontentloaded'})
   await p.locator('article button[aria-label="Switch reading mode"]:enabled').first().waitFor()
   await p.locator('article .deck-entry').getByRole('button',{name:'Present',exact:true}).click()
   const d=p.locator('dialog.lesson-deck[open]')
   await d.getByLabel('Jump to page').selectOption(String(pages.length))
   const embed=d.locator('.lesson-stage .doc-embed-quiz')
   assert.equal(await embed.getAttribute('data-question-codes'),codes.join(','))
   await embed.getByRole('button',{name:'Start quiz',exact:true}).click()
   const buttons=embed.locator('button.size-8[aria-label]')
   await buttons.first().waitFor()
   assert.equal(await buttons.count(),codes.length)
   await buttons.last().click()
   await embed.locator('.igclass-question').last().waitFor()
   await p.waitForTimeout(250)
   assert.equal(await embed.locator('.katex-error').count(),0)
   console.log(pair,codes.length,'questions, final item visible')
   await p.close()
  }
 }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
