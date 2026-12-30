// Run from a project with mathjax-full 3.x installed. Only process trusted, authored TeX.
const load = require('node:module').createRequire(process.cwd() + '/poster.cjs')
const { mathjax } = load('mathjax-full/js/mathjax.js')
const { TeX } = load('mathjax-full/js/input/tex.js')
const { SVG } = load('mathjax-full/js/output/svg.js')
const { liteAdaptor } = load('mathjax-full/js/adaptors/liteAdaptor.js')
const { RegisterHTMLHandler } = load('mathjax-full/js/handlers/html.js')
const { AllPackages } = load('mathjax-full/js/input/tex/AllPackages.js')
const adaptor = liteAdaptor()
RegisterHTMLHandler(adaptor)
const doc = mathjax.document('', {
  InputJax: new TeX({ packages: ['base','ams','mhchem','textmacros','boldsymbol'].filter(p=>AllPackages.includes(p)), formatError(_,e){throw e} }),
  OutputJax: new SVG({fontCache:'none'})
})
function formula(tex) {
  if (!tex.trim() || /[√∛∜]/u.test(tex)) throw Error('Use TeX radicals in '+tex)
  const html = adaptor.outerHTML(doc.convert(tex,{display:false}))
  if (/data-mml-node="merror"|data-mjx-error|<text[ >]/.test(html)) throw Error('Check TeX or missing glyph: '+tex)
  return html
}
// MathJax SVG viewBox units are thousandths of an em, relative to the baseline.
function formulaSvg(tex, x, baseline, size) {
  if (![x, baseline, size].every(Number.isFinite) || size <= 0) throw Error('Invalid formula placement')
  const svg = formula(tex).match(/<svg\b[\s\S]*<\/svg>/)?.[0]
  const box = svg?.match(/viewBox="([^"]+)"/)?.[1]
  if (!box) throw Error('Missing MathJax viewBox')
  const [, top, width, height] = box.split(/\s+/).map(Number)
  const scale = size / 1000
  return svg.replace(/^<svg[^>]*>/, `<svg data-formula="true" x="${x}" y="${baseline + top * scale}" width="${width * scale}" height="${height * scale}" viewBox="${box}">`)
}
// Invoke with Playwright page.evaluate after rendering the complete poster.
async function preflight() {
  await document.fonts.ready
  const errors = []
  const all = s => [...document.querySelectorAll(s)]
  if (all('parsererror').length) errors.push('Invalid XML')
  if (document.documentElement.localName === 'svg') {
    if (all('image,feImage,foreignObject,script').length) errors.push('Non-vector or active content')
    const ids = all('[id]').map(el => el.id)
    if (new Set(ids).size !== ids.length) errors.push('Duplicate IDs')
    for (const el of all('*')) for (const attr of el.attributes) {
      if (/^on/i.test(attr.name)) errors.push('Event handler')
      if (attr.localName === 'href' && (!attr.value.startsWith('#') || !document.getElementById(attr.value.slice(1)))) errors.push('Invalid reference')
    }
  }
  const walker=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const n=walker.currentNode
    if(n.parentElement.closest('script,style,mjx-container,.katex,svg[data-formula]'))continue
    if(/[√∛∜�□⁰¹²³⁴⁵⁶⁷⁸⁹₀-₉]|\\(?:sqrt|frac|ce|mathrm|vec)\b/.test(n.data)) errors.push('Unrendered: '+n.data)
  }
  if(all('.katex-error,[data-mjx-error],[data-mml-node="merror"]').length)errors.push('Formula error')
  for(const svg of all('mjx-container > svg,svg[data-formula]')) {
    const r = svg.getBoundingClientRect(), vb=svg.viewBox.baseVal
    // Nested SVG bounds measure the ink, which excludes glyph side bearings.
    const m = svg.getScreenCTM()
    const ratio = svg.hasAttribute('data-formula')
      ? svg.width.baseVal.value / svg.height.baseVal.value
      : r.width / r.height
    if(!r.width || !r.height || !m || Math.abs(ratio/(vb.width/vb.height)-1)>.04 ||
       Math.abs(Math.hypot(m.a,m.b)/Math.hypot(m.c,m.d)-1)>.04)errors.push('Zero or distorted SVG')
    for(let el=svg.parentElement;el;el=el.parentElement){
      if(el.matches('td,aside,section,footer,body,svg:root')||getComputedStyle(el).overflow!=='visible'){
        const b=el.getBoundingClientRect()
        if(r.left<b.left-1||r.right>b.right+1||r.top<b.top-1||r.bottom>b.bottom+1)errors.push('Outside '+el.tagName)
      }
    }
  }
  const roots=all(':is(mjx-container,svg[data-formula]) [data-mml-node="msqrt"],:is(mjx-container,svg[data-formula]) [data-mml-node="mroot"]')
  for(const root of roots){
    const bar=root.querySelector(':scope > rect')
    const b=bar?.getBoundingClientRect()
    const radicand=root.firstElementChild?.getBoundingClientRect()
    if(!b||b.width<1||b.height<0.5)errors.push('Missing or thin radical bar')
    else if(!radicand||b.left>radicand.left+2||b.right<radicand.right-2)errors.push('Short radical bar')
  }
  if(errors.length)throw Error(errors.join('\n'))
  return {expressions:all('mjx-container,.katex,svg[data-formula]').length,radicals:roots.length}
}
module.exports={formula,formulaSvg,preflight}
