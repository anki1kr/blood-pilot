param($endpoint,$payload,[int]$opens)
$ErrorActionPreference='Stop'
$utf=[Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding=$utf
$address=$utf.GetString([Convert]::FromBase64String($endpoint))
if($payload -and $payload.StartsWith('@')){
    $planFile=$payload.Substring(1)
    $steps=Get-Content $planFile -Raw -Encoding UTF8 | ConvertFrom-Json
    Remove-Item $planFile -Force -ErrorAction SilentlyContinue
}else{
    $steps=$utf.GetString([Convert]::FromBase64String($payload)) | ConvertFrom-Json
}
# PS 5.1 hands back a JSON array as one wrapped object, which ConvertTo-Json later writes as {value,Count}
$steps=@($steps | ForEach-Object {$_})
$owned=[Collections.Generic.List[string]]::new()
$socket=[Net.WebSockets.ClientWebSocket]::new()
$socket.Options.Proxy=$null
$seq=0
$marker='blood-agent-'+[guid]::NewGuid().ToString('N')
$sid=$null
$current=$null

# the page is loaded, or was parsed 3 s ago and only waits for a slow image or script
$loaded="(document.readyState==='complete'||(document.readyState==='interactive'&&performance.now()-(performance.getEntriesByType('navigation')[0]?.domInteractive??performance.now())>3000))"
function Invoke-Protocol($method,$params=@{},$session=$null){
    $script:seq++
    $msg=@{id=$seq;method=$method;params=$params}
    if($session){$msg.sessionId=$session}
    $timer=[Threading.CancellationTokenSource]::new(20000)
    try {
        $request=$utf.GetBytes(($msg | ConvertTo-Json -Compress -Depth 12))
        $socket.SendAsync([ArraySegment[byte]]::new($request),'Text',$true,$timer.Token).GetAwaiter().GetResult() | Out-Null
        $buf=[byte[]]::new(65536)
        do {
            $stream=[IO.MemoryStream]::new()
            do {
                $reply=$socket.ReceiveAsync([ArraySegment[byte]]::new($buf),$timer.Token).GetAwaiter().GetResult()
                if($reply.MessageType -eq 'Close'){throw 'Disconnected'}
                $stream.Write($buf,0,$reply.Count)
            } until($reply.EndOfMessage)
            $event=$utf.GetString($stream.ToArray()) | ConvertFrom-Json
            $stream.Dispose()
            if($null -ne $script:heard -and !$event.id){Add-Heard $event}
        } until($event.id -eq $seq)
        if($event.error){throw "$method`: $($event.error.message)"}
        return $event.result
    } finally {$timer.Dispose()}
}
function Add-Heard($e){
    $p=$e.params
    $line=switch($e.method){
        'Runtime.exceptionThrown'{$d=$p.exceptionDetails;$t=if($d.exception.description){$d.exception.description}else{$d.text};"error: uncaught $(($t -split "`n")[0]) ($($d.url):$($d.lineNumber+1))"}
        'Log.entryAdded'{if($p.entry.level -in 'error','warning'){"$($p.entry.level): $($p.entry.text) ($($p.entry.url))"}}
        'Runtime.consoleAPICalled'{if($p.type -in 'error','warning','assert'){"$($p.type): "+(($p.args | ForEach-Object {if($null -ne $_.value){$_.value}else{$_.description}}) -join ' ')}}
    }
    if($line -and $script:heard.Count -lt 50){$script:heard.Add($line)}
}
function Invoke-Page($expression){
    $r=Invoke-Protocol Runtime.evaluate @{expression=$expression;awaitPromise=$true;returnByValue=$true} $script:sid
    if($r.exceptionDetails){throw $r.exceptionDetails.exception.description}
    $r.result.value
}
function Clear-Pointer {
    if($script:sid){try{Invoke-Page "document.getElementById('$marker')?.remove();document.getElementById('$marker-pill')?.remove();if(document.title.startsWith('[BP] '))document.title=document.title.slice(5);delete window['$marker']" | Out-Null}catch{}}
}
# up to 600 wide is a phone unless the step says otherwise; no width gives the normal size back
function Set-View($step){
    $mobile=$false
    if($step.width){
        $mobile=if($null -ne $step.mobile){[bool]$step.mobile}else{$step.width -le 600}
        $height=if($step.height){$step.height}elseif($step.width -le 600){844}else{800}
        $scale=if($step.scale){$step.scale}else{1}
        Invoke-Protocol Emulation.setDeviceMetricsOverride @{width=$step.width;height=$height;deviceScaleFactor=$scale;mobile=$mobile} $script:sid | Out-Null
    }else{Invoke-Protocol Emulation.clearDeviceMetricsOverride @{} $script:sid | Out-Null}
    Invoke-Protocol Emulation.setTouchEmulationEnabled @{enabled=$mobile} $script:sid | Out-Null
}
function Close-Owned($id){
    if($owned.Contains($id)){
        Invoke-Protocol Target.closeTarget @{targetId=$id} | Out-Null
        $owned.Remove($id) | Out-Null
    }
}
function Invoke-Plan($planSteps,$planOpens){
    $outLines=[Collections.Generic.List[string]]::new()
    $planOk=$false
    $view=$null
    try{
        foreach($step in $planSteps){
            $op=$step.op
            if($op -in 'new','use','active'){
                Clear-Pointer
                # the bridge outlives its tabs (failure cleanup, or closed by hand), so the old session may already be gone
                if($script:sid){try{Invoke-Protocol Target.detachFromTarget @{sessionId=$script:sid} | Out-Null}catch{}; $script:sid=$null}
                if($op -eq 'active' -or ($op -eq 'use' -and !$step.url)){
                    $pages=@((Invoke-Protocol Target.getTargets).targetInfos | Where-Object {$_.type -eq 'page'})
                    if($pages.Count -eq 0){throw 'No open page tab found'}
                    $picked=$null
                    foreach($pg in $pages){
                        try{
                            $tsid=(Invoke-Protocol Target.attachToTarget @{targetId=$pg.targetId;flatten=$true}).sessionId
                            $focused=(Invoke-Protocol Runtime.evaluate @{expression="document.hasFocus()";returnByValue=$true} $tsid).result.value
                            Invoke-Protocol Target.detachFromTarget @{sessionId=$tsid} | Out-Null
                            if($focused){$picked=$pg; break}
                        }catch{}
                    }
                    if(!$picked){$picked=$pages[-1]}
                    $script:current=$picked.targetId
                } elseif($op -eq 'use'){
                    $matchesFound=@((Invoke-Protocol Target.getTargets).targetInfos | Where-Object {$_.type -eq 'page' -and $_.url -ceq $step.url})
                    if($matchesFound.Count -ne 1){throw 'Need exactly one matching tab'}
                    $script:current=$matchesFound[0].targetId
                } else {
                    if($owned.Count -ge 3){Close-Owned $owned[0]}
                    $script:current=(Invoke-Protocol Target.createTarget @{url='about:blank'}).targetId
                    $owned.Add($script:current)
                }
                $script:sid=(Invoke-Protocol Target.attachToTarget @{targetId=$script:current;flatten=$true}).sessionId
                Invoke-Protocol Target.activateTarget @{targetId=$script:current} | Out-Null
                try{Invoke-Page "if(!document.title.startsWith('[BP] '))document.title='[BP] '+document.title" | Out-Null}catch{}
                if($op -eq 'new' -and $step.width){$view=$step}
                if($op -eq 'new' -and $view){Set-View $view}
                if($op -eq 'new' -and $step.url -ne 'about:blank'){
                    $nav=Invoke-Protocol Page.navigate @{url=$step.url} $script:sid
                    if($nav.errorText){throw $nav.errorText}
                    for($i=0;$i -lt 500;$i++){
                        try{if(Invoke-Page "location.href!=='about:blank' && $loaded"){break}}catch{if($_ -notmatch 'context'){throw}}
                        Start-Sleep -Milliseconds 20
                    }
                    if($i -eq 500){throw 'Navigation timeout'}
                }
                continue
            }
            if($op -in 'upload','close','drag'){throw "$op needs task or mcp"}
            if($op -eq 'goto'){
                $nav=Invoke-Protocol Page.navigate @{url=$step.url} $script:sid
                if($nav.errorText){throw $nav.errorText}
                for($i=0;$i -lt 500;$i++){
                    try{if(Invoke-Page $loaded){break}}catch{if($_ -notmatch 'context'){throw}}
                    Start-Sleep -Milliseconds 20
                }
                if($i -eq 500){throw 'Navigation timeout'}
                continue
            }
            if($op -eq 'back'){
                Invoke-Page "history.back()" | Out-Null
                Start-Sleep -Milliseconds 120
                for($i=0;$i -lt 500;$i++){
                    try{if(Invoke-Page $loaded){break}}catch{if($_ -notmatch 'context'){throw}}
                    Start-Sleep -Milliseconds 20
                }
                continue
            }
            if($op -eq 'errors'){
                # the browser keeps a page's messages and replays them to whoever starts listening
                $script:heard=[Collections.Generic.List[string]]::new()
                foreach($d in 'Runtime','Log'){Invoke-Protocol "$d.enable" @{} $script:sid | Out-Null}
                Invoke-Page '1' | Out-Null
                foreach($d in 'Runtime','Log'){Invoke-Protocol "$d.disable" @{} $script:sid | Out-Null}
                $outLines.Add($(if($script:heard.Count){$script:heard -join "`n"}else{'no console errors or warnings'}))
                $script:heard=$null
                continue
            }
            if($op -eq 'viewport'){$view=if($step.width){$step}else{$null};Set-View $step;continue}
            if($op -eq 'screenshot'){
                $ask=@{format='png'}
                if($step.full){
                    $size=(Invoke-Protocol Page.getLayoutMetrics @{} $script:sid).cssContentSize
                    $ask.captureBeyondViewport=$true
                    $ask.clip=@{x=0;y=0;width=$size.width;height=[Math]::Min($size.height,16000);scale=1}
                }
                $shot=Invoke-Protocol Page.captureScreenshot $ask $script:sid
                [IO.File]::WriteAllBytes($step.path,[Convert]::FromBase64String($shot.data))
                continue
            }
            if($op -eq 'press'){
                foreach($type in 'keyDown','keyUp'){
                    $k=@{type=$type;key=$step.key;code=$step.key}
                    if($step.key -eq 'Enter'){$k.text="`r";$k.windowsVirtualKeyCode=13}
                    Invoke-Protocol Input.dispatchKeyEvent $k $script:sid | Out-Null
                }
                continue
            }
            if($address -eq 'fresh' -and $null -eq $step.delay -and $null -eq $step.fast){$step | Add-Member -NotePropertyName fast -NotePropertyValue $true -Force}
            $json=$step | ConvertTo-Json -Compress -Depth 10
            $js=__JS__
            if($op -eq 'wait'){
                if(!$step.selector -and $step.ms){Start-Sleep -Milliseconds ([int]$step.ms);continue}
                $waited=[Diagnostics.Stopwatch]::StartNew()
                for($i=0;$i -lt 500;$i++){
                    try{if(Invoke-Page "($js)($json,'$marker')"){break}}catch{if($_ -notmatch 'context|navigat'){throw}}
                    if($step.optional -and $waited.ElapsedMilliseconds -gt 6000){break}
                    Start-Sleep -Milliseconds 20
                }
                if($i -eq 500 -and !$step.optional){throw "Timeout waiting for $($step.selector)"}
                continue
            }
            $result=Invoke-Page "($js)($json,'$marker')"
            if($op -eq 'hover'){
                $point=$result | ConvertFrom-Json
                Invoke-Protocol Input.dispatchMouseEvent @{type='mouseMoved';x=$point.x;y=$point.y} $script:sid | Out-Null
            } elseif($op -in 'click','fill'){
                $point=$result | ConvertFrom-Json
                if($point.done){continue}
                foreach($type in 'mouseMoved','mousePressed','mouseReleased'){
                    Invoke-Protocol Input.dispatchMouseEvent @{type=$type;x=$point.x;y=$point.y;button='left';clickCount=1} $script:sid | Out-Null
                }
                $landed=$true
                try{$landed=Invoke-Page "($js)({op:'landed',focus:$(if($op -eq 'fill'){'true'}else{'false'})},'$marker')"}catch{}
                if($landed -eq $false){[Console]::Error.WriteLine("the browser did not deliver the real $op, so it was done through the page")}
                if($op -eq 'fill'){
                    if(!(Invoke-Page "($js)({op:'focused'},'$marker')")){throw 'Focus changed'}
                    Invoke-Protocol Input.insertText @{text=$step.value} $script:sid | Out-Null
                }
            } elseif($null -ne $result){$outLines.Add([string]$result)}
        }
        $planOk=$true
    } finally {
        if($socket.State -eq 'Open'){
            Clear-Pointer
            if(-not $freshDir){
                foreach($id in $owned.ToArray()){if(!$planOk -or ($planOpens -gt 3 -and $id -ne $script:current)){try{Close-Owned $id}catch{}}}
            }
        }
    }
    return ,$outLines.ToArray()
}

try {
    if($address -eq 'fresh'){
        $freshDir=Join-Path $env:TEMP $marker
        $chrome=@("$env:ProgramFiles/Google/Chrome/Application/chrome.exe","$env:LOCALAPPDATA/BraveSoftware/Brave-Browser/Application/brave.exe","$env:LOCALAPPDATA/Google/Chrome/Application/chrome.exe") | Where-Object {Test-Path $_} | Select-Object -First 1
        if(!$chrome){throw 'Chrome or Brave required'}
        $proc=Start-Process -FilePath $chrome -ArgumentList @('--headless=new','--disable-background-networking','--no-first-run','--remote-debugging-port=0',('--user-data-dir="'+$freshDir+'"'),'about:blank') -PassThru -WindowStyle Hidden
        $portFile=Join-Path $freshDir DevToolsActivePort
        for($i=0;$i -lt 600 -and !(Test-Path $portFile);$i++){Start-Sleep -Milliseconds 20}
    }
    if($portFile -and (Test-Path $portFile)){
        $p=Get-Content $portFile
        if($p[0] -notmatch '^\d+$' -or $p[1] -notmatch '^/devtools/browser/[a-z0-9-]+$'){throw 'Invalid debug endpoint'}
        $ws="ws://127.0.0.1:"+$p[0]+$p[1]
    }
    elseif($address -match '^\d{1,5}$'){
        $ws=(Invoke-RestMethod "http://127.0.0.1:$address/json/version" -MaximumRedirection 0 -TimeoutSec 5).webSocketDebuggerUrl
    }
    if($ws -notmatch '^ws://(127\.0\.0\.1|localhost):\d+/devtools/browser(/[a-z0-9-]+)?$'){throw 'Expected local browser endpoint'}
    $socket.ConnectAsync([uri]$ws,[Threading.CancellationTokenSource]::new(20000).Token).GetAwaiter().GetResult() | Out-Null

    if($steps[0].op -eq 'each'){
        # one JSON line per page, so a dead address does not take the others with it
        foreach($page in $steps){
            try{
                $said=@{ok=$true;text=((Invoke-Plan @($page.steps) 1) -join "`n")}
                # short page + a bot check's own words: never handed over as the site's content, never worked around
                if(Invoke-Page "(t=>t.length<1500&&/performing security verification|verify(ing)? (that )?you are (a )?human|checking your browser before|^just a moment/i.test(document.title+'\n'+t)||/^just a moment/i.test(document.title))(document.body?.innerText??'')"){
                    throw 'Bot check: the site asks for a human, so its content was not read. Open it in your own browser: blood-pilot task brave'
                }
            }catch{$said=@{ok=$false;text=[string]$_.Exception.Message}}
            [Console]::WriteLine((ConvertTo-Json $said -Compress))
        }
    }else{
        $lines=Invoke-Plan $steps $opens
        foreach($ln in $lines){[Console]::WriteLine($ln)}
    }
} finally {
    if($socket.State -eq 'Open' -and $freshDir){
        try{Invoke-Protocol Browser.close | Out-Null}catch{}
    }
    $socket.Dispose()
    try{if($proc -and !$proc.HasExited -and !$proc.WaitForExit(3000)){$proc.Kill()}}catch{}
    if($freshDir){
        for($k=0;$k -lt 25 -and (Test-Path $freshDir);$k++){
            Remove-Item -Recurse -Force $freshDir -ErrorAction SilentlyContinue
            if(Test-Path $freshDir){Start-Sleep -Milliseconds 100}
        }
    }
}
