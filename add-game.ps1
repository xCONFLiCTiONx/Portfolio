<#
.SYNOPSIS
    Quickly adds or updates a game entry in portfolio.config.json for the /games/ page.

.EXAMPLE
    .\add-game.ps1 -Title "My Game" -WebsiteUrl "https://mygame.xconflictionx.cc/" -Tagline "Sci-fi action" -Status "Open Beta" -Platforms "Windows","Android" -Genre "Action"
.EXAMPLE
    .\add-game.ps1 -Title "My Game" -WebsiteUrl "https://mygame.xconflictionx.cc/" -Image "C:\path\to\cover.webp" -GitHubUrl "https://github.com/xCONFLiCTiONx/MyGame" -GameJoltUrl "https://gamejolt.com/games/..."
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true, Position = 0)]
    [string]$Title,

    [Parameter(Mandatory = $true, Position = 1)]
    [string]$WebsiteUrl,

    [string]$Tagline = "",
    [string]$Description = "",
    [string]$Status = "In Development",
    [string[]]$Platforms = @("Windows"),
    [string]$Genre = "",
    [string]$Image = "",
    [string]$GitHubUrl = "",
    [string]$GameJoltUrl = "",
    [string]$ItchUrl = "",
    [string]$TrailerUrl = "",
    [string]$Id = ""
)

$ErrorActionPreference = "Stop"
$configPath = Join-Path $PSScriptRoot "portfolio.config.json"
$assetsDir = Join-Path $PSScriptRoot "games\assets"

if ([string]::IsNullOrWhiteSpace($Id)) {
    $Id = ($Title.ToLower() -replace '[^a-z0-9]+', '-').Trim('-')
}

if ([string]::IsNullOrWhiteSpace($Tagline)) {
    $Tagline = Read-Host "Enter short tagline (press Enter to skip)"
}

if ([string]::IsNullOrWhiteSpace($Description)) {
    $Description = Read-Host "Enter description (press Enter to skip)"
}

# Handle optional local image copy or URL passthrough
$resolvedImage = ""
if (-not [string]::IsNullOrWhiteSpace($Image)) {
    if ($Image -match '^https?://' -or $Image.StartsWith("games/")) {
        $resolvedImage = $Image
    } elseif (Test-Path -LiteralPath $Image) {
        if (-not (Test-Path -LiteralPath $assetsDir)) {
            New-Item -ItemType Directory -Path $assetsDir -Force | Out-Null
        }
        $ext = [System.IO.Path]::GetExtension($Image).ToLowerInvariant()
        if ([string]::IsNullOrWhiteSpace($ext)) { $ext = ".png" }
        $destName = "$Id$ext"
        $destPath = Join-Path $assetsDir $destName
        Copy-Item -LiteralPath $Image -Destination $destPath -Force
        $resolvedImage = "games/assets/$destName"
        Write-Host "Copied artwork to $resolvedImage" -ForegroundColor Cyan
    } else {
        throw "Image path or URL not found: $Image"
    }
}

$links = @()
if (-not [string]::IsNullOrWhiteSpace($GameJoltUrl)) {
    $links += [ordered]@{ label = "Game Jolt"; url = $GameJoltUrl }
}
if (-not [string]::IsNullOrWhiteSpace($ItchUrl)) {
    $links += [ordered]@{ label = "itch.io"; url = $ItchUrl }
}
if (-not [string]::IsNullOrWhiteSpace($GitHubUrl)) {
    $links += [ordered]@{ label = "GitHub"; url = $GitHubUrl }
}
if (-not [string]::IsNullOrWhiteSpace($TrailerUrl)) {
    $links += [ordered]@{ label = "Trailer"; url = $TrailerUrl }
}

$cfg = Get-Content -Path $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $cfg.games) {
    $cfg | Add-Member -NotePropertyName games -NotePropertyValue @()
}

$entry = [ordered]@{
    id          = $Id
    title       = $Title
    tagline     = $Tagline
    description = $Description
    websiteUrl  = $WebsiteUrl
    image       = $resolvedImage
    status      = $Status
    platforms   = @($Platforms)
    genre       = $Genre
    enabled     = $true
    links       = @($links)
}

$existing = @($cfg.games | Where-Object { $_.id -ne $Id })
$cfg.games = @($existing) + @($entry)

$json = $cfg | ConvertTo-Json -Depth 10
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($configPath, $json, $utf8NoBom)

Write-Host "[OK] Saved '$Title' ($WebsiteUrl) in portfolio.config.json" -ForegroundColor Green
Write-Host "     View on: https://xconflictionx.cc/games/" -ForegroundColor DarkGray
