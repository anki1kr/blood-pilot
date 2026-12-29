async (s,id)=>{
  const state=window[id] ||= {refs:[]}
  const all=css=>Array.from(document.querySelectorAll(css))
  const text=e=>(e.innerText??e.textContent??'').trim()
  const json=JSON.stringify
  const sleep=ms=>new Promise(r=>setTimeout(r,ms))
  const ref=/^@e(\d+)$/.exec(s.selector)
  function target(){
    if(ref){
      const node=state.refs[Number(ref[1])-1]
      if(!node?.isConnected) throw Error('Stale reference, take another snapshot')
      return node
    }
    const nodes=all(s.selector)
    if(nodes.length>1) throw Error('Ambiguous selector')
    return nodes[0]
  }
  function toMarkdown(root){
    const skip=new Set(['SCRIPT','STYLE','NOSCRIPT','SVG','NAV','FOOTER','ASIDE'])
    const lines=[],seen=new Set()
    function walk(node){
      if(!node||node.nodeType!==1)return
      if(!s.selector&&skip.has(node.tagName))return
      const tag=node.tagName
      if(/^H[1-6]$/.test(tag)){
        const t=text(node);if(t&&!seen.has(t)){seen.add(t);lines.push('#'.repeat(Number(tag[1]))+' '+t)}return
      }
      if(tag==='PRE'){const t=text(node);if(t)lines.push('```\n'+t+'\n```');return}
      if(tag==='BLOCKQUOTE'){const t=text(node);if(t)lines.push('> '+t.replace(/\n+/g,'\n> '));return}
      if(tag==='LI'){const t=text(node);if(t&&!seen.has(t)){seen.add(t);lines.push('- '+t)}return}
      if(tag==='P'){
        const parts=[]
        for(const c of node.childNodes){
          if(c.nodeType===3)parts.push(c.textContent)
          else if(c.nodeType===1&&c.tagName==='A'&&c.href){const lt=text(c);parts.push(lt?`[${lt}](${c.href})`:'')}
          else if(c.nodeType===1)parts.push(c.innerText??c.textContent??'')
        }
        const t=parts.join('').replace(/\s+/g,' ').trim()
        if(t&&!seen.has(t)){seen.add(t);lines.push(t)}
        return
      }
      for(const c of node.children)walk(c)
    }
    walk(root)
    if(!lines.length)return text(root)
    return `# ${document.title||location.href}\nSource: ${location.href}\n\n`+lines.join('\n\n')
  }
  switch(s.op){
    case 'html':return document.documentElement.outerHTML
    case 'read':case 'text':return text(s.selector?target():document.body)
    case 'markdown':return toMarkdown(s.selector?target():(document.querySelector('main,article,[role=main]')||document.body))
    case 'metadata':return json({title:document.querySelector('meta[property="og:title"]')?.content||document.title,url:location.href,description:document.querySelector('meta[name=description]')?.content})
    case 'links':return json(all(s.selector||'a[href]').map(a=>({url:a.href,text:text(a)})))
    case 'images':return json(all(s.selector||'img[src]').map(img=>({src:img.currentSrc||img.src,alt:(img.alt||'').trim(),width:img.naturalWidth||img.width,height:img.naturalHeight||img.height})).filter(i=>i.src&&i.width>1&&i.height>1))
    case 'tables':return json(all('table').map(t=>Array.from(t.rows,r=>Array.from(r.cells,text))))
    case 'scrape':return json(all(s.selector).map(el=>s.fields?
      Object.fromEntries(Object.entries(s.fields).map(([key,css])=>{const child=el.querySelector(css);return [key,child?text(child):null]})):
      s.attribute?el.getAttribute(s.attribute):text(el)))
    case 'scroll':window.scrollBy(0,s.pixels??600);return
    case 'eval':{
      const res=await (0,eval)(s.expression??s.script??'null')
      return typeof res==='string'?res:json(res)
    }
    case 'snapshot':
      state.refs=all('input,button,select,textarea,a[href],[role=button],[contenteditable=true]').filter(e=>e.checkVisibility())
      return json(state.refs.map((e,i)=>({ref:'@e'+(i+1),role:e.role||e.localName,name:e.ariaLabel||e.placeholder||text(e).slice(0,100)})))
  }
  if(s.op==='wait')return !!target()?.checkVisibility()
  let el
  for(let i=0;i<100;i++){
    el=target()
    if(el?.checkVisibility({opacityProperty:true,visibilityProperty:true}))break
    await sleep(100)
  }
  if(!el?.checkVisibility({opacityProperty:true,visibilityProperty:true}))throw Error('Element unavailable')
  if(s.op==='fill'&&(!el.matches('textarea,input:not([type]),input:is([type=text],[type=email],[type=search],[type=url],[type=tel],[type=password])')||el.readOnly))throw Error('Expected editable input')
  if(s.op==='select'){
    if(el.tagName!=='SELECT')throw Error('Expected select element')
    const want=String(s.value??s.label??'')
    const opt=Array.from(el.options).find(o=>o.value===want||o.text.trim()===want)
    if(!opt)throw Error('Option not found: '+want)
    el.value=opt.value
    el.dispatchEvent(new Event('input',{bubbles:true}))
    el.dispatchEvent(new Event('change',{bubbles:true}))
    return json({value:el.value,text:opt.text.trim()})
  }
  el.scrollIntoView({block:'center',behavior:'instant'})
  const box=el.getBoundingClientRect(),x=box.x+box.width/2,y=box.y+box.height/2
  const waitMs=s.fast?0:(s.delay??360)
  if(waitMs>0){
    let pill=document.getElementById(id+'-pill')
    if(!pill){
      pill=document.createElement('div')
      pill.id=id+'-pill'
      pill.setAttribute('aria-hidden','true')
      pill.style.cssText='position:fixed;top:12px;right:12px;pointer-events:none;z-index:2147483647;background:#0d1321;color:#f8fafc;border:1px solid #e63946;font:600 12px system-ui;padding:5px 10px;border-radius:999px;box-shadow:0 4px 12px rgba(0,0,0,.35)'
      document.documentElement.append(pill)
    }
    pill.textContent='Blood Pilot \u2022 '+(s.label||s.op)
    let cursor=document.getElementById(id)
    if(!cursor){
      cursor=document.createElement('div')
      cursor.id=id
      cursor.setAttribute('aria-hidden','true')
      cursor.style.cssText='position:fixed;left:50%;top:50%;pointer-events:none;z-index:2147483647;transition:left .28s,top .28s;background:#142744;color:white;font:600 14px system-ui;padding:5px 10px;border-radius:0 8px 8px'
      document.documentElement.append(cursor)
      cursor.getBoundingClientRect()
    }
    cursor.textContent='\u2196 '+(s.label||s.op)
    cursor.style.left=x+'px'
    cursor.style.top=y+'px'
    await sleep(waitMs)
  }
  if(!el.isConnected||el.matches(':disabled,[aria-disabled=true]')||!el.contains(document.elementFromPoint(x,y)))throw Error('Blocked or moved target')
  state.target=el
  return json({x,y})
}