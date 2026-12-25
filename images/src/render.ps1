[CmdletBinding()]
param(
    [string]$EdgePath = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $EdgePath)) {
    throw "Microsoft Edge not found at '$EdgePath'. Pass -EdgePath with the correct executable."
}

$sourceDir = $PSScriptRoot
$imagesDir = Split-Path -Parent $sourceDir
$profileDir = Join-Path ([System.IO.Path]::GetTempPath()) ("bpt-scm-render-" + [System.Guid]::NewGuid().ToString("N"))

$renders = @(
    @{ Html = "repository-open-graph.html"; Png = "repository-open-graph.png"; Size = "1280,640" }
)

try {
    foreach ($render in $renders) {
        $htmlPath = Join-Path $sourceDir $render.Html
        $pngPath = Join-Path $imagesDir $render.Png
        $tempPng = Join-Path $imagesDir (".render-" + $render.Png)

        if (-not (Test-Path -LiteralPath $htmlPath)) {
            throw "Missing source file: $htmlPath"
        }

        $uri = ([System.Uri]$htmlPath).AbsoluteUri
        $arguments = @(
            "--headless=new",
            "--disable-gpu",
            "--hide-scrollbars",
            "--force-device-scale-factor=1",
            "--window-size=$($render.Size)",
            "--screenshot=$tempPng",
            "--user-data-dir=$profileDir",
            $uri
        )

        # Edge writes harmless diagnostic noise to stderr on some Windows setups.
        # Keep that from becoming a terminating error under Windows PowerShell 5.1.
        $previousErrorAction = $ErrorActionPreference
        $ErrorActionPreference = "SilentlyContinue"
        try {
            Remove-Item -LiteralPath $tempPng -Force -ErrorAction SilentlyContinue
            & $EdgePath @arguments 2>$null | Out-Null
        }
        finally {
            $ErrorActionPreference = $previousErrorAction
        }

        if (-not (Test-Path -LiteralPath $tempPng) -or (Get-Item -LiteralPath $tempPng).Length -eq 0) {
            throw "Render failed: $($render.Html)"
        }

        Move-Item -LiteralPath $tempPng -Destination $pngPath -Force
        Write-Host ("rendered {0}" -f $render.Png)
    }
}
finally {
    if (Test-Path -LiteralPath $profileDir) {
        Remove-Item -LiteralPath $profileDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}
