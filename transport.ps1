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
$stateFile=Join-Path $env:TEMP 'blood-pilot-brave.json'
$errFile=Join-Path $env:TEMP 'blood-pilot-brave.err'

if($opens -eq -3){
    if(!(Test-Path $stateFile)){Write-Output '{"active":false,"controlledTabs":[]}'; exit 0}
    try{
        $st=Get-Content $stateFile -Raw | ConvertFrom-Json
        $res=Invoke-RestMethod "http://127.0.0.1:$($st.port)/status" -Method Post -Body (@{token=$st.token}|ConvertTo-Json -Compress) -ContentType 'application/json' -TimeoutSec 5
        Write-Output ($res | ConvertTo-Json -Compress -Depth 6)
    }catch{
        Write-Output '{"active":false,"controlledTabs":[]}'
    }
    exit 0
}

if($opens -eq -2){
    if(Test-Path $stateFile){
        try{
            $st=Get-Content $stateFile -Raw | ConvertFrom-Json
            Invoke-RestMethod "http://127.0.0.1:$($st.port)/stop" -Method Post -Body (@{token=$st.token}|ConvertTo-Json -Compress) -ContentType 'application/json' -TimeoutSec 5 | Out-Null
        }catch{}
        Remove-Item $stateFile -Force -ErrorAction SilentlyContinue
    }
    exit 0
}

if($address -eq 'brave' -and $opens -ge 0){
    if(Test-Path $stateFile){
        try{
            $st=Get-Content $stateFile -Raw | ConvertFrom-Json
            $body=@{token=$st.token;steps=$steps;opens=$opens} | ConvertTo-Json -Compress -Depth 12
            $res=Invoke-RestMethod "http://127.0.0.1:$($st.port)/run" -Method Post -Body $utf.GetBytes($body) -ContentType 'application/json; charset=utf-8' -TimeoutSec 300
            if(-not $res.ok){throw $res.error}
            foreach($ln in $res.lines){[Console]::WriteLine($ln)}
            exit 0
        }catch{
            if($_.Exception.Message -notmatch 'Unable to connect|actively refused|connection was forcibly closed'){throw}
            Remove-Item $stateFile -Force -ErrorAction SilentlyContinue
        }
    }
    Remove-Item $errFile -Force -ErrorAction SilentlyContinue
    [Console]::Error.WriteLine("Waiting for Brave 'Allow remote debugging?' click (up to 120s)...")
    $daemonFile=Join-Path $env:TEMP 'blood-pilot-brave-daemon.ps1'
    [IO.File]::WriteAllText($daemonFile,$MyInvocation.MyCommand.ScriptBlock.ToString(),$utf)
    $win=$env:SystemRoot
    $dp=Start-Process -FilePath "$win\System32\WindowsPowerShell\v1.0\powershell.exe" -ArgumentList @('-NoProfile','-NonInteractive','-File',$daemonFile,$endpoint,'W10=','-1') -WindowStyle Hidden -PassThru
    for($i=0;$i -lt 1200;$i++){
        if(Test-Path $stateFile){break}
        if($dp.HasExited){
            $msg=if(Test-Path $errFile){Get-Content $errFile -Raw}else{'Brave remote debugging bridge failed to start'}
            throw $msg.Trim()
        }
        Start-Sleep -Milliseconds 100
    }
    if(!(Test-Path $stateFile)){
        try{$dp.Kill()}catch{}
        throw "Timed out waiting for Brave 'Allow remote debugging' approval (enable at brave://inspect/#remote-debugging)"
    }
    $st=Get-Content $stateFile -Raw | ConvertFrom-Json
    $body=@{token=$st.token;steps=$steps;opens=$opens} | ConvertTo-Json -Compress -Depth 12
    $res=Invoke-RestMethod "http://127.0.0.1:$($st.port)/run" -Method Post -Body $utf.GetBytes($body) -ContentType 'application/json; charset=utf-8' -TimeoutSec 300
    if(-not $res.ok){throw $res.error}
    foreach($ln in $res.lines){[Console]::WriteLine($ln)}
    exit 0
}

$owned=[Collections.Generic.List[string]]::new()
$socket=[Net.WebSockets.ClientWebSocket]::new()
$socket.Options.Proxy=$null
$seq=0
$marker='blood-agent-'+[guid]::NewGuid().ToString('N')
$sid=$null
$current=$null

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
        } until($event.id -eq $seq)
        if($event.error){throw "$method`: $($event.error.message)"}
        return $event.result
    } finally {$timer.Dispose()}
}
function Invoke-Page($expression){
    $r=Invoke-Protocol Runtime.evaluate @{expression=$expression;awaitPromise=$true;returnByValue=$true} $script:sid
    if($r.exceptionDetails){throw $r.exceptionDetails.exception.description}
    $r.result.value
}
function Clear-Pointer {
    if($script:sid){try{Invoke-Page "document.getElementById('$marker')?.remove();document.getElementById('$marker-pill')?.remove();if(document.title.startsWith('[BP] '))document.title=document.title.slice(5);delete window['$marker']" | Out-Null}catch{}}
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
    try{
        foreach($step in $planSteps){
            $op=$step.op
            if($op -in 'new','use','active'){
                Clear-Pointer
                if($script:sid){Invoke-Protocol Target.detachFromTarget @{sessionId=$script:sid} | Out-Null; $script:sid=$null}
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
                if($op -eq 'new' -and $step.url -ne 'about:blank'){
                    $nav=Invoke-Protocol Page.navigate @{url=$step.url} $script:sid
                    if($nav.errorText){throw $nav.errorText}
                    for($i=0;$i -lt 500;$i++){
                        try{if(Invoke-Page "location.href!=='about:blank' && document.readyState==='complete'"){break}}catch{if($_ -notmatch 'context'){throw}}
                        Start-Sleep -Milliseconds 20
                    }
                    if($i -eq 500){throw 'Navigation timeout'}
                }
                continue
            }
            if($op -eq 'goto'){
                $nav=Invoke-Protocol Page.navigate @{url=$step.url} $script:sid
                if($nav.errorText){throw $nav.errorText}
                for($i=0;$i -lt 500;$i++){
                    try{if(Invoke-Page "document.readyState==='complete'"){break}}catch{if($_ -notmatch 'context'){throw}}
                    Start-Sleep -Milliseconds 20
                }
                if($i -eq 500){throw 'Navigation timeout'}
                continue
            }
            if($op -eq 'back'){
                Invoke-Page "history.back()" | Out-Null
                Start-Sleep -Milliseconds 120
                for($i=0;$i -lt 500;$i++){
                    try{if(Invoke-Page "document.readyState==='complete'"){break}}catch{if($_ -notmatch 'context'){throw}}
                    Start-Sleep -Milliseconds 20
                }
                continue
            }
            if($op -eq 'screenshot'){
                $shot=Invoke-Protocol Page.captureScreenshot @{format='png'} $script:sid
                [IO.File]::WriteAllBytes($step.path,[Convert]::FromBase64String($shot.data))
                continue
            }
            if($op -eq 'press'){
                foreach($type in 'keyDown','keyUp'){Invoke-Protocol Input.dispatchKeyEvent @{type=$type;key=$step.key;code=$step.key} $script:sid | Out-Null}
                continue
            }
            if($address -eq 'fresh' -and $null -eq $step.delay -and $null -eq $step.fast){$step | Add-Member -NotePropertyName fast -NotePropertyValue $true -Force}
            $json=$step | ConvertTo-Json -Compress -Depth 10
            $js=__JS__
            if($op -eq 'wait'){
                if(!$step.selector -and $step.ms){Start-Sleep -Milliseconds ([int]$step.ms);continue}
                for($i=0;$i -lt 500;$i++){
                    try{if(Invoke-Page "($js)($json,'$marker')"){break}}catch{if($_ -notmatch 'context|navigat'){throw}}
                    Start-Sleep -Milliseconds 20
                }
                if($i -eq 500){throw "Timeout waiting for $($step.selector)"}
                continue
            }
            $result=Invoke-Page "($js)($json,'$marker')"
            if($op -eq 'hover'){
                $point=$result | ConvertFrom-Json
                Invoke-Protocol Input.dispatchMouseEvent @{type='mouseMoved';x=$point.x;y=$point.y} $script:sid | Out-Null
            } elseif($op -in 'click','fill'){
                $point=$result | ConvertFrom-Json
                foreach($type in 'mouseMoved','mousePressed','mouseReleased'){
                    Invoke-Protocol Input.dispatchMouseEvent @{type=$type;x=$point.x;y=$point.y;button='left';clickCount=1} $script:sid | Out-Null
                }
                if($op -eq 'fill'){
                    if(!(Invoke-Page "window['$marker'].target===document.activeElement")){throw 'Focus changed'}
                    Invoke-Page "document.activeElement.select()" | Out-Null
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
    } elseif($address -eq 'brave'){
        $portFile="$env:LOCALAPPDATA/BraveSoftware/Brave-Browser/User Data/DevToolsActivePort"
    }
    if($portFile -and (Test-Path $portFile)){
        $p=Get-Content $portFile
        if($p[0] -notmatch '^\d+$' -or $p[1] -notmatch '^/devtools/browser/[a-z0-9-]+$'){throw 'Invalid debug endpoint'}
        $ws="ws://127.0.0.1:"+$p[0]+$p[1]
    } elseif($address -eq 'brave'){$ws='ws://127.0.0.1:9222/devtools/browser'}
    elseif($address -match '^\d{1,5}$'){
        $ws=(Invoke-RestMethod "http://127.0.0.1:$address/json/version" -MaximumRedirection 0 -TimeoutSec 5).webSocketDebuggerUrl
    }
    if($ws -notmatch '^ws://(127\.0\.0\.1|localhost):\d+/devtools/browser(/[a-z0-9-]+)?$'){throw 'Expected local browser endpoint'}
    try{
        $wsTimeout=if($address -eq 'brave'){120000}else{20000}
        $socket.ConnectAsync([uri]$ws,[Threading.CancellationTokenSource]::new($wsTimeout).Token).GetAwaiter().GetResult() | Out-Null
    }catch{
        $msg=if($address -eq 'brave'){"Unable to connect to Brave CDP ($ws). Enable brave://inspect/#remote-debugging and click Allow."}else{$_.Exception.Message}
        if($opens -eq -1){[IO.File]::WriteAllText($errFile,$msg,$utf)}
        throw $msg
    }

    if($opens -eq -1){
        $tcp=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
        $tcp.Start(); $bPort=$tcp.LocalEndpoint.Port; $tcp.Stop()
        $tok=[guid]::NewGuid().ToString('N')
        $http=[Net.HttpListener]::new()
        $http.Prefixes.Add("http://127.0.0.1:$bPort/")
        $http.Start()
        [IO.File]::WriteAllText($stateFile,(@{port=$bPort;token=$tok;pid=$PID}|ConvertTo-Json -Compress),$utf)
        try{
            while($http.IsListening -and $socket.State -eq 'Open'){
                $ctx=$http.GetContext()
                $req=$ctx.Request; $resp=$ctx.Response
                $sr=[IO.StreamReader]::new($req.InputStream,$utf)
                $raw=$sr.ReadToEnd(); $sr.Dispose()
                $payloadObj=@{ok=$false;error='Bad request';lines=@()}
                try{
                    $body=$raw | ConvertFrom-Json
                    if($body.token -ne $tok){throw 'Unauthorized'}
                    if($req.Url.AbsolutePath -eq '/stop'){
                        $payloadObj=@{ok=$true;lines=@()}
                        $outBytes=$utf.GetBytes(($payloadObj|ConvertTo-Json -Compress))
                        $resp.ContentType='application/json'; $resp.OutputStream.Write($outBytes,0,$outBytes.Length); $resp.Close()
                        break
                    }
                    if($req.Url.AbsolutePath -eq '/status'){
                        $allTargets=@((Invoke-Protocol Target.getTargets).targetInfos | Where-Object {$_.type -eq 'page'})
                        $tabs=@()
                        foreach($t in $allTargets){
                            if($owned.Contains($t.targetId) -or $t.targetId -eq $script:current){
                                $tabs+=@{id=$t.targetId;title=$t.title;url=$t.url;owned=$owned.Contains($t.targetId);current=($t.targetId -eq $script:current)}
                            }
                        }
                        $payloadObj=@{active=$true;port=$bPort;pid=$PID;controlledTabs=@($tabs)}
                    }
                    if($req.Url.AbsolutePath -eq '/run'){
                        $lines=Invoke-Plan $body.steps ([int]$body.opens)
                        $payloadObj=@{ok=$true;lines=@($lines)}
                    }
                }catch{
                    $payloadObj=@{ok=$false;error=$_.Exception.Message;lines=@()}
                }
                $outBytes=$utf.GetBytes(($payloadObj|ConvertTo-Json -Compress -Depth 6))
                $resp.ContentType='application/json; charset=utf-8'
                $resp.OutputStream.Write($outBytes,0,$outBytes.Length); $resp.Close()
            }
        } finally {
            $http.Stop()
            Remove-Item $stateFile -Force -ErrorAction SilentlyContinue
        }
    } else {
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
