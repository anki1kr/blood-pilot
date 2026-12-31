async (s,id,base)=>{
  // ids: element -> number, so a ref keeps naming the same element across snapshots. base: numbers
  // handed out on earlier documents, so a ref from the previous page can never hit a new element.
  const state=window[id] ||= {refs:[],ids:new WeakMap(),n:0}
  // frames from other sites run their own copy of this file: every copy counts on from the highest number used
  state.n=Math.max(state.n,base||0)
  const all=css=>Array.from(document.querySelectorAll(css))
  const text=e=>(e.innerText??e.textContent??'').trim()
  const clean=t=>String(t??'').replace(/\s+/g,' ').trim()
  const cut=(t,n)=>t.length>n?t.slice(0,n)+'…':t
  const json=JSON.stringify
  // the engine acts on this marker, so the page's own words must never contain it
  const FRAME='[cross-origin frame '
  const plain=t=>t.replaceAll(FRAME,'('+FRAME.slice(1))
  const secret=e=>e.type==='password'||/cc-|one-time-code/.test(e.getAttribute('autocomplete')||'')
  const shownValue=e=>secret(e)?'':e.value
  const sleep=ms=>new Promise(r=>setTimeout(r,ms))
  const ref=/^@e\d+$/.test(s.selector)
  const frameDoc=e=>{try{return e.tagName==='IFRAME'||e.tagName==='FRAME'?e.contentDocument:null}catch{return null}}
  const refOf=e=>{let n=state.ids.get(e);if(!n){n=++state.n;state.ids.set(e,n);state.refs[n]=e}return '@e'+n}

  // same-origin frames and open shadow roots are part of the page a person sees
  function deep(root,css,out=[]){
    out.push(...root.querySelectorAll(css))
    for(const e of root.querySelectorAll('*')){
      const sub=e.shadowRoot||frameDoc(e)
      if(sub)deep(sub,css,out)
    }
    return out
  }
  const isRef=/^@e(\d+)$/
  function target(sel=s.selector){
    const known=isRef.exec(sel)
    if(known){
      const node=state.refs[Number(known[1])]
      if(!node?.isConnected) throw Error('Stale reference '+sel+', take a new snapshot')
      return node
    }
    const nodes=String(sel).startsWith('text=')?byText(String(sel).slice(5)):byCss(sel)
    if(nodes.length<2)return nodes[0]
    const seen=nodes.filter(e=>e.checkVisibility({visibilityProperty:true}))
    // none on screen: wait for the first, and report it as hidden rather than offering hidden refs
    if(seen.length<2)return seen[0]||nodes[0]
    throw Error('Ambiguous selector '+sel+': '+seen.length+' matches, use one of '+
      seen.slice(0,8).map(e=>refOf(e)+' "'+cut(clean(e.innerText||shownValue(e)||labelOf(e)||e.placeholder||e.name),30)+'"').join(', '))
  }
  function byCss(css){
    try{const nodes=all(css);return nodes.length?nodes:deep(document,css)}
    catch{throw Error('Not a CSS selector: '+css+'. Use @eN from the last reply, text=Label, or CSS')}
  }
  // text=Label: what agents trained on other tools write. Exact name first, then a part of one.
  function byText(label){
    const want=clean(label.replace(/^["']|["']$/g,'')).toLowerCase()
    const name=e=>clean(labelOf(e)||e.innerText||shownValue(e)||e.alt).toLowerCase()
    const shown=deep(document,'body *').filter(e=>!SKIP.has(e.tagName)&&e.checkVisibility({visibilityProperty:true}))
    for(const match of [n=>n===want,n=>n.includes(want)]){
      const found=shown.filter(e=>match(name(e)))
      const acting=found.filter(e=>e.matches(NATIVE+',[role],[onclick]'))
      // otherwise the innermost element carrying the words
      const pick=acting.length?acting:found.filter(e=>!found.some(o=>o!==e&&e.contains(o)))
      if(pick.length)return pick
    }
    return []
  }

  const SKIP=new Set(['SCRIPT','STYLE','NOSCRIPT','TEMPLATE','HEAD','META','LINK','svg'])
  const ROLES=new Set(['button','link','tab','menuitem','menuitemcheckbox','menuitemradio','checkbox','radio','switch','option','combobox','textbox','searchbox','slider','treeitem'])
  const NATIVE='input,button,select,textarea,a[href],summary'
  function control(e,style,inPointer){
    const tag=e.tagName
    if(tag==='INPUT')return e.type==='hidden'?null:e.type==='text'?'input':e.type==='submit'||e.type==='button'||e.type==='reset'||e.type==='image'?'button':['checkbox','radio','file'].includes(e.type)?e.type:'input:'+e.type
    if(tag==='SELECT')return 'select'
    if(tag==='TEXTAREA')return 'textarea'
    if(tag==='BUTTON'||tag==='SUMMARY')return 'button'
    if(tag==='A'&&e.hasAttribute('href'))return 'link'
    if(e.isContentEditable&&!e.parentElement?.isContentEditable)return 'editable'
    if(tag==='BODY'||tag==='HTML'||tag==='LABEL'||e.querySelector(NATIVE))return null
    const role=e.getAttribute('role')
    if(ROLES.has(role))return role
    if(!inPointer&&(e.getAttribute('draggable')==='true'||/^(grab|move)$/.test(style.cursor)))return 'draggable'
    const acts=e.onclick||e.hasAttribute('onclick')||(style.cursor==='pointer'&&!inPointer)||(e.hasAttribute('tabindex')&&e.tabIndex>=0)
    // a long block that happens to listen for clicks is content, not a control
    return acts&&clean(e.innerText).length<=200?'clickable':null
  }
  function labelOf(e){
    const by=e.getAttribute('aria-labelledby')
    if(by){const t=clean(by.split(/\s+/).map(i=>e.getRootNode().getElementById?.(i)?.textContent).join(' '));if(t)return t}
    if(e.ariaLabel)return e.ariaLabel
    const lab=e.labels?.[0]
    if(lab){const t=clean(Array.from(lab.childNodes).filter(c=>c!==e&&!c.contains?.(e)).map(c=>c.textContent).join(' '));if(t)return t}
    return ''
  }
  function nameOf(e,kind){
    let n=labelOf(e)
    if(!n&&e.tagName==='INPUT'&&kind==='button')n=e.value||e.alt
    if(!n&&!/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)&&kind!=='editable')n=clean(e.innerText||e.textContent)||e.querySelector('img[alt]')?.alt||e.querySelector('svg title')?.textContent
    return cut(clean(n||e.placeholder||e.title||e.getAttribute('name')||e.id||e.getAttribute('href')||e.classList[0]),kind==='link'||kind==='clickable'?140:80)
  }
  function facts(e,kind){
    const f={}
    if(e.tagName==='SELECT'){
      f.value=clean(Array.from(e.selectedOptions,o=>o.text).join(', '))
      f.options=Array.from(e.options,o=>clean(o.text))
    }else if(kind==='checkbox'||kind==='radio'){
      if(e.checked)f.checked=true
    }else if(e.tagName==='INPUT'||e.tagName==='TEXTAREA'){
      if(e.value&&kind!=='button')f.value=secret(e)?'(hidden)':cut(clean(e.value),80)
    }else if(kind==='editable'){
      f.value=cut(clean(e.innerText),80)
    }
    if(e.getAttribute('aria-checked')==='true')f.checked=true
    if(e.getAttribute('aria-selected')==='true')f.selected=true
    if(e.getAttribute('aria-expanded'))f.expanded=e.getAttribute('aria-expanded')==='true'
    if(e.matches(':disabled,[aria-disabled=true]'))f.disabled=true
    return f
  }
  // the page as a person reads it: text in order, with every control named where it sits
  function outline(root){
    const lines=[],found=[]
    let line=''
    const flush=()=>{const t=plain(clean(line));if(t&&!/^(-|#+|\|)$/.test(t))lines.push(t);line=''}
    function walk(e,inPointer,silent){
      if(e.tagName==='BR'){flush();return}
      if(SKIP.has(e.tagName)||(typeof e.id==='string'&&e.id.startsWith(id)))return
      const style=e.ownerDocument.defaultView.getComputedStyle(e)
      if(style.display==='none')return
      const shown=style.visibility!=='hidden'
      const cell=style.display==='table-cell'
      const block=!cell&&!/^(inline|contents)/.test(style.display)
      if(cell&&clean(line))line+=' | '
      const kind=shown&&control(e,style,inPointer)
      if(kind){
        const entry={ref:refOf(e),role:e.getAttribute('role')||e.localName,name:nameOf(e,kind),...facts(e,kind)}
        found.push(entry)
        let d=entry.ref+(kind==='link'?'':' '+kind)+' "'+entry.name+'"'
        if(entry.options){
          const shownOptions=entry.options.slice(0,40).map(o=>cut(o,40))
          d+=' = "'+entry.value+'" options: '+shownOptions.join(' | ')+(entry.options.length>40?' | +'+(entry.options.length-40)+' more':'')
        }else if(entry.value)d+=' value="'+entry.value+'"'
        for(const flag of ['checked','selected','disabled'])if(entry[flag])d+=' '+flag
        if('expanded' in entry)d+=entry.expanded?' expanded':' collapsed'
        if(block)flush()
        line+=' '+d+' '
        if(block)flush()
        return
      }
      if(block)flush()
      if(/^H[1-6]$/.test(e.tagName))line+='#'.repeat(Number(e.tagName[1]))+' '
      else if(e.tagName==='LI')line+='- '
      const inner=frameDoc(e)?.body
      if(/^I?FRAME$/.test(e.tagName)&&!inner){
        // the engine replaces this line with what the frame shows
        const r=e.getBoundingClientRect()
        if(shown&&r.height>40&&r.width>40){flush();lines.push(FRAME+refOf(e)+': '+plain(cut(e.src,100))+']')}
        return
      }
      // which frame the words below came from, by the name its author gave it
      const label=inner&&shown&&clean(e.name||e.title||e.id)
      if(label){flush();lines.push('[frame "'+plain(cut(label,60))+'"]')}
      const kids=inner?[inner]:e.shadowRoot?e.shadowRoot.childNodes:e.tagName==='SLOT'&&e.assignedNodes().length?e.assignedNodes():e.childNodes
      // a label's words are already the name of its control, when that control is on the page to carry them
      const quiet=silent||(e.tagName==='LABEL'&&e.control?.checkVisibility())
      for(const c of kids){
        if(c.nodeType===3){if(shown&&!quiet)line+=c.textContent}
        else if(c.nodeType===1)walk(c,/^(pointer|grab|move)$/.test(style.cursor),quiet)
      }
      if(block)flush()
    }
    if(root)walk(root,false,false)
    flush()
    return {lines,found}
  }
  function view(root){
    const {lines,found}=outline(root)
    if(s.format==='json')return json(found)
    const head=s.inner?'':plain(cut(clean(document.title.replace(/^\[BP\] /,'')),120))+' — '+location.href+'\n'
    if(s.find){
      const want=String(s.find).toLowerCase().split('|').map(clean).filter(Boolean)
      const keep=new Set()
      lines.forEach((l,i)=>{if(l.startsWith(FRAME))keep.add(i);else if(i>=(s.from||0)&&want.some(w=>l.toLowerCase().includes(w)))for(let k=Math.max(0,i-1);k<=Math.min(lines.length-1,i+2);k++)keep.add(k)})
      // a paragraph is cut to the words around its first match, at spaces so no @eN ref is halved
      const near=l=>{
        if(l.length<=300)return l
        const low=l.toLowerCase(),at=want.map(w=>low.indexOf(w)).filter(a=>a>=0)
        let a=Math.max(0,(at.length?Math.min(...at):0)-100),b=Math.min(l.length,a+300)
        if(a)a=l.indexOf(' ',a)+1||a
        if(b<l.length)b=l.lastIndexOf(' ',b)>a?l.lastIndexOf(' ',b):b
        return (a?'…':'')+l.slice(a,b)+(b<l.length?'…':'')
      }
      let out='',last=-1
      for(const i of [...keep].sort((a,b)=>a-b)){
        const piece=(last>=0&&last!==i-1?'…\n':'')+near(lines[i])+'\n'
        if(out&&out.length+piece.length>(s.max||4000)){out+='[more matches: narrow the words, or from:'+i+']\n';break}
        out+=piece;last=i
      }
      return head+(out?out.trimEnd():s.inner?'':'(nothing matches "'+s.find+'")')
    }
    const max=s.max||12000,from=s.from||0
    let size=0,end=from
    while(end<lines.length&&size+lines[end].length<max)size+=lines[end++].length+1
    if(end===from&&end<lines.length)return head+cut(lines[from],max)+'\n[more: from:'+(from+1)+']'
    return head+lines.slice(from,end).join('\n')+(end<lines.length?'\n['+(lines.length-end)+' more lines: snapshot with find:"words|other", from:'+end+' or selector]':'')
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
      s.attribute&&(s.attribute!=='text'||el.hasAttribute('text'))?el.getAttribute(s.attribute):text(el)))
    case 'scroll':{
      if(!s.selector){window.scrollBy(0,s.pixels??600);return}
      const end=at=>(at||document.body).scrollIntoView({block:'end',behavior:'instant'})
      if(!s.count){end(target());return}
      // lists that load more at the bottom: go on until there are enough, or nothing new came for 2.5 s
      let had=-1,since=Date.now()
      for(const start=Date.now();Date.now()-start<18000&&Date.now()-since<2500;){
        const found=byCss(s.selector)
        if(found.length>=s.count)return
        if(found.length!==had){had=found.length;since=Date.now()}
        end(found[had-1]);window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})
        await sleep(60)
      }
      return 'only '+had+' of '+s.count+' '+s.selector+' after scrolling to the end'
    }
    case 'eval':{
      const res=await (0,eval)(s.expression??s.script??'null')
      return typeof res==='string'?res:json(res)
    }
    case 'snapshot':return view(s.selector?target():document.body)
    case 'press':{
      const parts=String(s.key).split('+'),key=parts.pop()||'+'
      const modifiers=parts.reduce((m,p)=>m|({alt:1,control:2,ctrl:2,meta:4,shift:8}[p.toLowerCase()]||0),0)
      const name=key==='Space'?' ':key
      const known={Enter:13,Tab:9,Escape:27,Backspace:8,Delete:46,ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40,Home:36,End:35,PageUp:33,PageDown:34,' ':32}
      const out={key:name,code:name===' '?'Space':name.length>1?name:/[a-z]/i.test(name)?'Key'+name.toUpperCase():/\d/.test(name)?'Digit'+name:'',windowsVirtualKeyCode:known[name]||(name.length===1?name.toUpperCase().charCodeAt(0):0),modifiers}
      const typed=name==='Enter'?'\r':name.length===1&&!(modifiers&6)?name:''
      if(typed)out.text=typed
      return json(out)
    }
    // a browser prompt can swallow real clicks without an error: then the page is clicked directly, and the reply says so
    case 'landed':{
      if(state.felt!==false||!state.target?.isConnected)return true
      state.felt=true
      state.target.focus()
      if(!s.focus)state.target.click()
      return false
    }
    case 'focused':{
      const el=state.target
      if(el.getRootNode().activeElement!==el&&!el.contains(el.ownerDocument.activeElement))return false
      state.options=options(el)
      if(el.select)el.select();else el.ownerDocument.getSelection().selectAllChildren(el)
      return true
    }
    // suggestions often arrive some time after the typing: wait for them, or for the open list to change
    case 'suggested':{
      const el=state.target
      if(!el?.isConnected||!(el.role==='combobox'||/^(list|both)$/.test(el.ariaAutoComplete||'')||el.ariaHasPopup==='listbox'))return false
      const end=performance.now()+(state.options?600:1200)
      while(performance.now()<end){
        const now=options(el)
        if(now&&now!==state.options)return true
        await new Promise(r=>setTimeout(r,40))
      }
      return false
    }
    case 'upload':{
      const el=target()
      if(el?.type!=='file')throw Error('Expected a file input: '+s.selector)
      return el
    }
  }
  function options(el){
    return [...new Set([el.getRootNode(),el.ownerDocument])].flatMap(d=>[...d.querySelectorAll('[role=option]')]).filter(o=>o.checkVisibility()).map(o=>o.textContent).join('\n')
  }
  // where a box in an element's own document sits in the top page of this copy
  function origin(e,box){
    let left=box.x,top=box.y
    for(let f=e.ownerDocument.defaultView.frameElement;f;f=f.ownerDocument.defaultView.frameElement){
      const r=f.getBoundingClientRect();left+=r.x+f.clientLeft;top+=r.y+f.clientTop
    }
    return {left,top}
  }
  function ensureOverlayStyle(){
    if(document.getElementById(id+'-style'))return
    const st=document.createElement('style')
    st.id=id+'-style'
    st.textContent='@keyframes bp-ripple{0%{transform:translate(-50%,-50%) scale(.35);opacity:.85}100%{transform:translate(-50%,-50%) scale(2.1);opacity:0}}@keyframes bp-press{0%{transform:scale(1)}45%{transform:scale(.84)}100%{transform:scale(1)}}@keyframes bp-glow{0%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(1.03)}}'
    ;(document.head||document.documentElement).append(st)
  }
  function highlight(targetEl){
    if(!targetEl?.getBoundingClientRect)return
    const r=origin(targetEl,targetEl.getBoundingClientRect()),box=targetEl.getBoundingClientRect()
    if(box.width<=0||box.height<=0)return
    const glow=document.createElement('div')
    glow.setAttribute('aria-hidden','true')
    glow.style.cssText='position:fixed;left:'+r.left+'px;top:'+r.top+'px;width:'+box.width+'px;height:'+box.height+'px;border-radius:8px;border:1.5px solid rgba(255,255,255,.6);background:rgba(255,255,255,.06);pointer-events:none;z-index:2147483646;animation:bp-glow .28s ease-out forwards'
    document.documentElement.append(glow)
    const done=()=>glow.remove()
    glow.addEventListener('animationend',done,{once:true})
    setTimeout(done,340)
  }
  function ripple(px,py){
    ensureOverlayStyle()
    const ring=document.createElement('div')
    ring.setAttribute('aria-hidden','true')
    ring.style.cssText='position:fixed;left:'+px+'px;top:'+py+'px;width:24px;height:24px;border-radius:999px;border:2px solid #e63946;background:rgba(230,57,70,.16);pointer-events:none;z-index:2147483647;animation:bp-ripple .34s cubic-bezier(.22,1,.36,1) forwards'
    document.documentElement.append(ring)
    const done=()=>ring.remove()
    ring.addEventListener('animationend',done,{once:true})
    setTimeout(done,420)
  }
  async function point(x,y,targetEl){
    const waitMs=s.fast?0:(s.delay??150)
    if(waitMs<=0)return
    ensureOverlayStyle()
    let cursor=document.getElementById(id)
    if(!cursor){
      cursor=document.createElement('div')
      cursor.id=id
      cursor.setAttribute('aria-hidden','true')
      cursor.style.cssText='position:fixed;left:50%;top:50%;pointer-events:none;z-index:2147483647;transition:left .16s cubic-bezier(.22,1,.36,1),top .16s cubic-bezier(.22,1,.36,1);filter:drop-shadow(0 5px 12px rgba(0,0,0,.42))'
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
      svg.setAttribute('width','28')
      svg.setAttribute('height','28')
      svg.setAttribute('viewBox','0 0 24 24')
      svg.style.cssText='display:block;transform-origin:3px 3px'
      const path=document.createElementNS('http://www.w3.org/2000/svg','path')
      path.setAttribute('d','M4 3L19.5 12.2C20.2 12.6 20 13.7 19.2 13.9L12.4 15.1L8.8 20.6C8.3 21.3 7.2 21.1 7 20.3L4 3Z')
      path.setAttribute('fill','#0f172a')
      path.setAttribute('stroke','#ffffff')
      path.setAttribute('stroke-width','2.2')
      path.setAttribute('stroke-linecap','round')
      path.setAttribute('stroke-linejoin','round')
      svg.append(path)
      const tag=document.createElement('div')
      tag.className='bp-tag'
      tag.style.cssText='position:absolute;left:20px;top:20px;white-space:nowrap;background:rgba(15,23,42,.92);backdrop-filter:blur(6px);color:#f8fafc;border:1px solid rgba(255,255,255,.22);font:600 11px/1.1 system-ui;padding:4px 8px;border-radius:999px;box-shadow:0 4px 12px rgba(0,0,0,.35)'
      cursor.append(svg,tag)
      document.documentElement.append(cursor)
      cursor.getBoundingClientRect()
    }
    const tag=cursor.querySelector('.bp-tag')
    if(tag)tag.textContent=s.label||s.op
    cursor.style.left=x+'px'
    cursor.style.top=y+'px'
    await sleep(waitMs)
    const svg=cursor.querySelector('svg')
    if(svg){
      svg.style.animation='none'
      svg.getBoundingClientRect()
      svg.style.animation='bp-press .18s ease-out'
    }
    ripple(x,y)
    highlight(targetEl)
  }
  // what a real click at that point would land on, through shadow roots and frames
  function probe(px,py,el){
    let hit=document.elementFromPoint(px,py),hx=px,hy=py
    for(;hit;){
      const inShadow=hit.shadowRoot?.elementFromPoint(hx,hy)
      if(inShadow&&inShadow!==hit){hit=inShadow;continue}
      const doc=frameDoc(hit)
      if(doc){
        const r=hit.getBoundingClientRect();hx-=r.x+hit.clientLeft;hy-=r.y+hit.clientTop
        const inFrame=doc.elementFromPoint(hx,hy)
        if(inFrame){hit=inFrame;continue}
      }
      break
    }
    let onTarget=hit?.closest?.('label')?.control===el
    for(let n=hit;n&&!onTarget;n=n.assignedSlot||n.parentNode||n.host)onTarget=n===el
    return {hit,onTarget}
  }
  const blocked=(sel,hit)=>Error('Blocked target: '+sel+' is covered by '+(hit?hit.localName+(hit.id?'#'+hit.id:'')+' "'+cut(clean(hit.innerText),60)+'"':'nothing clickable'))
  // a point inside a frame from another site, in the coordinates of the page around it
  if(s.op==='framebox'){
    const f=target(),css=getComputedStyle(f)
    const at=()=>{const o=origin(f,f.getBoundingClientRect());return [o.left+f.clientLeft+parseFloat(css.paddingLeft)+s.x,o.top+f.clientTop+parseFloat(css.paddingTop)+s.y]}
    let [x,y]=at()
    if(y<0||y>innerHeight||x<0||x>innerWidth){scrollBy({left:x<0||x>innerWidth?x-innerWidth/2:0,top:y-innerHeight/2,behavior:'instant'});[x,y]=at()}
    await point(x,y,el)
    const {hit,onTarget}=probe(x,y,f)
    if(!onTarget)throw blocked(s.selector,hit)
    return json({x,y})
  }
  if(s.op==='wait'){
    if(s.text)return document.body.innerText.toLowerCase().includes(String(s.text).toLowerCase())
    if(ref)return !!target()?.checkVisibility()
    // waiting for "a result row" must not fail because there are several
    const nodes=String(s.selector).startsWith('text=')?byText(String(s.selector).slice(5)):byCss(s.selector)
    return nodes.some(e=>e.checkVisibility())
  }
  // custom checkboxes and radios are drawn over a transparent native one
  const visible=e=>e?.checkVisibility({opacityProperty:!/^(checkbox|radio)$/.test(e.type),visibilityProperty:true})
  let el
  // bounded by the clock, not a try count: hidden windows stretch timers to 1 s, and past 20 s the CDP call is aborted
  // an element that is there but hidden is usually behind a closed menu, so it gets less time than a missing one
  for(const start=Date.now();;){
    el=target()
    if(visible(el)||Date.now()-start>=(s.timeout??(el?1500:5000)))break
    await sleep(100)
  }
  if(!visible(el))throw Error('Element unavailable: '+s.selector+(el?' is hidden':' matches nothing'))
  if(s.op==='fill'&&(el.readOnly||!(el.isContentEditable||el.tagName==='TEXTAREA'||el.tagName==='INPUT'&&!/^(checkbox|radio|file|button|submit|reset|image|hidden)$/.test(el.type))))throw Error('Expected editable input: '+s.selector)
  const fire=()=>{el.dispatchEvent(new Event('input',{bubbles:true,composed:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}
  if(s.op==='select'){
    if(el.tagName!=='SELECT')throw Error('Expected select element: '+s.selector)
    const want=String(s.value??s.label??'')
    const low=clean(want).toLowerCase()
    const options=Array.from(el.options)
    const opt=options.find(o=>o.value===want||o.text.trim()===want)||options.find(o=>clean(o.text).toLowerCase()===low)
    if(!opt)throw Error('Option not found: '+want+'. Options: '+cut(options.map(o=>clean(o.text)).join(' | '),300))
    el.value=opt.value
    fire()
    return json({value:el.value,text:opt.text.trim()})
  }
  let x,y,hit,onTarget
  // a page may swap the element while the pointer travels, or still be fading an overlay out: look again for 1.5 s
  for(const from=Date.now();;){
    el.scrollIntoView({block:'center',behavior:'instant'})
    // first line box: the middle of a wrapped link's full box can be empty space
    const box=el.getClientRects()[0]||el.getBoundingClientRect()
    const {left,top}=origin(el,box)
    x=left+box.width/2;y=top+box.height/2
    await point(x,y,el)
    ;({hit,onTarget}=probe(x,y,el))
    // a sticky bar or footer often hides only part of a control: use the part a person can still click
    for(const [fx,fy] of [[.5,.08],[.5,.92],[.08,.5],[.92,.5]]){
      if(onTarget)break
      const px=left+box.width*fx,py=top+box.height*fy
      if(probe(px,py,el).onTarget){
        onTarget=true;x=px;y=py
        const cursor=document.getElementById(id)
        if(cursor){cursor.style.left=x+'px';cursor.style.top=y+'px';ripple(x,y)}
      }
    }
    if(el.isConnected&&onTarget||Date.now()-from>=1500)break
    await sleep(100)
    const again=target()
    if(visible(again))el=again
  }
  if(!el.isConnected)throw Error('Target moved: '+s.selector)
  if(el.matches(':disabled,[aria-disabled=true]'))throw Error('Element is disabled: '+s.selector)
  if(!onTarget)throw blocked(s.selector,hit)
  state.target=el
  state.felt=false
  state.near=false
  state.ears?.abort()
  state.ears=new AbortController()
  const hear=(types,then)=>{for(const type of types)el.ownerDocument.defaultView.addEventListener(type,e=>{if(e.isTrusted)then()},{capture:true,signal:state.ears.signal})}
  // any one of these will do: a page may keep some of them to itself, and a second click would be worse than none.
  // A release alone does not count: the press went somewhere else, so there was no click
  hear(['pointerdown','mousedown','click'],()=>state.felt=true)
  hear(['pointermove','mousemove'],()=>state.near=true)
  if(s.op==='drag'){
    const to=target(s.to)
    if(!to)throw Error('Element unavailable: '+s.to+' matches nothing')
    const middle=e=>{const b=e.getBoundingClientRect(),o=origin(e,b);return [o.left+b.width/2,o.top+b.height/2]}
    to.scrollIntoView({block:'nearest',behavior:'instant'})
    ;[x,y]=middle(el)
    const [tx,ty]=middle(to)
    const inside=(a,b)=>a>=0&&b>=0&&a<=innerWidth&&b<=innerHeight
    if(!inside(x,y)||!inside(tx,ty))throw Error('Both ends of the drag must fit on the screen together')
    // HTML drag and drop is run by the browser, not by mouse events, so it is played to the page directly
    const held=el.closest('[draggable=true]')
    if(held){
      const data=new DataTransfer()
      const send=(e,type,cx,cy)=>e.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,composed:true,dataTransfer:data,clientX:cx,clientY:cy}))
      if(send(held,'dragstart',x,y)){
        await sleep(20)
        send(to,'dragenter',tx,ty);send(to,'dragover',tx,ty);send(to,'drop',tx,ty)
      }
      send(held,'dragend',tx,ty)
      return json({x,y,done:true})
    }
    return json({x,y,tx,ty})
  }
  if(s.op==='fill'){
    const value=String(s.value??'')
    // pickers have no typing caret, and typing nothing deletes nothing: assign these directly
    if(el.isContentEditable){
      if(!value){el.textContent='';fire();return json({x,y,done:true})}
    }else if(!value||/^(date|time|month|week|datetime-local|number|range|color)$/.test(el.type)){
      const view=el.ownerDocument.defaultView
      const proto=el.tagName==='TEXTAREA'?view.HTMLTextAreaElement:view.HTMLInputElement
      Object.getOwnPropertyDescriptor(proto.prototype,'value').set.call(el,value)
      if(value&&el.type!=='range'&&!el.value)throw Error('Value not accepted by '+el.type+' input: '+value)
      fire()
      return json({x,y,done:true})
    }
  }
  return json({x,y})
}
