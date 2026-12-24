# Keep the same table boundaries and update rules as codex_config.py.
function Split-TomlParts([string]$Text, [string]$Separator) {
  $Start = 0
  $Stack = New-Object 'System.Collections.Generic.Stack[string]'
  foreach ($Token in $TomlTokens.Matches($Text)) {
    $Value = $Token.Value
    if ($Value -eq '"' -or $Value -eq "'") { throw 'Unterminated TOML string' }
    if ($Value -eq '[') { $Stack.Push(']') }
    elseif ($Value -eq '{') { $Stack.Push('}') }
    elseif ($Value -eq ']' -or $Value -eq '}') {
      if (!$Stack.Count -or $Stack.Pop() -ne $Value) { throw 'Unexpected TOML delimiter' }
    } elseif ($Value -eq $Separator -and !$Stack.Count) {
      $Text.Substring($Start, $Token.Index - $Start)
      $Start = $Token.Index + $Token.Length
    }
  }
  if ($Stack.Count) { throw 'Unclosed TOML table or array' }
  if ($Start -lt $Text.Length) { $Text.Substring($Start) }
}

function Get-TomlKeyParts([string]$Text) {
  foreach ($Part in (Split-TomlParts $Text '.')) {
    $Part.Trim().Trim([char]34, [char]39)
  }
}

function Add-TomlEntry([string[]]$Section, [string]$Statement) {
  $Pair = @(Split-TomlParts $Statement '=')
  if ($Pair.Count -ne 2) { throw 'Expected TOML assignment' }
  $Parts = @($Section) + @(Get-TomlKeyParts $Pair[0])
  $Name = $Parts -join '.'
  $Value = $Pair[1].Trim()
  if ($Name -ceq 'model_providers') {
    $Tables['model_providers'] = New-Object 'System.Collections.Generic.List[object]'
  }
  if ($Tables.ContainsKey($Name) -and !($Parts -match '\.')) {
    if ($Name -ceq 'features.code_mode' -and $Value -cmatch '^(true|false)$') {
      $Tables[$Name].Add(@{ Key = 'enabled'; Line = "enabled = $Value" })
    } elseif ($Value.StartsWith('{') -and $Value.EndsWith('}')) {
      foreach ($Entry in (Split-TomlParts $Value.Substring(1, $Value.Length - 2) ',')) {
        if ($Entry.Trim() -and !(Add-TomlEntry $Parts $Entry.Trim())) {
          $Tables[$Name].Add(@{ Key = ''; Line = $Entry.Trim() })
        }
      }
    } else { throw "Expected a TOML table for $Name" }
    return $true
  }
  for ($Depth = $Parts.Count - 1; $Depth -ge $Section.Count -and $Depth -gt 0; $Depth--) {
    $Parent = [string]::Join('.', [string[]]$Parts, 0, $Depth)
    if (!$Tables.ContainsKey($Parent) -or $Parent.Split('.').Count -ne $Depth) { continue }
    $Key = [string]::Join('.', [string[]]$Parts, $Depth, $Parts.Count - $Depth)
    if ($Parent -in @($HeadersTable, $EnvHeadersTable)) { $Key = $Key.ToLowerInvariant() }
    $RawParts = @(Split-TomlParts $Pair[0] '.')
    $OriginalKey = [string]::Join('.', [string[]]$RawParts, $Depth - $Section.Count, $Parts.Count - $Depth).Trim()
    $Tables[$Parent].Add(@{ Key = $Key; Line = "$OriginalKey = $Value" })
    return $true
  }
  return $false
}

$ProviderTable = 'model_providers.aether'
$HeadersTable = "$ProviderTable.http_headers"
$EnvHeadersTable = "$ProviderTable.env_http_headers"
$Tables = [hashtable]::new([StringComparer]::Ordinal)
$TableNames = @($ProviderTable, $HeadersTable, $EnvHeadersTable)
if ($CodexNativeImageGen) { $TableNames += @('features', 'features.code_mode') }
foreach ($Name in $TableNames) {
  $Tables[$Name] = New-Object 'System.Collections.Generic.List[object]'
}
$Result = New-Object 'System.Collections.Generic.List[string]'
$Section = @()
$Managed = $false
$Text = if (Test-Path -LiteralPath $Path) { [IO.File]::ReadAllText($Path) } else { '' }
foreach ($Line in (Split-TomlParts $Text "`n")) {
  $Statement = $TomlTokens.Replace($Line, {
    param($Token)
    if (!$Token.Value.StartsWith('#')) { return $Token.Value }
    return ''
  }).Trim()
  if ($Statement.StartsWith('[')) {
    $Section = $null
    $Managed = $false
    if (!$Statement.StartsWith('[[')) {
      $Section = @(Get-TomlKeyParts $Statement.Substring(1, $Statement.Length - 2))
      $Managed = $Tables.ContainsKey(($Section -join '.')) -and !($Section -match '\.')
    }
    if ($Managed) {
      if (($Section -join '.') -ceq $ProviderTable -and $Result.Count -and $Result[-1].StartsWith('# Managed by ')) {
        $Result.RemoveAt($Result.Count - 1)
      }
      continue
    }
  } elseif ($Statement -and $null -ne $Section) {
    if (!$Section.Count -and $Statement -cmatch '^(model_provider|"model_provider"|''model_provider'')\s*=') { continue }
    if (Add-TomlEntry $Section $Statement) { continue }
  }
  $Result.Add($Line)
}

$Result.Insert(0, 'model_provider = "aether"')
while ($Result.Count -and !$Result[-1].Trim()) { $Result.RemoveAt($Result.Count - 1) }
if ($Tables['model_providers'].Count) {
  $Result.Add('')
  $Result.Add('[model_providers]')
  foreach ($Entry in $Tables['model_providers']) { $Result.Add($Entry.Line) }
}
$Result.Add('')
$Result.Add("# Managed by $SiteName")
$Result.Add('[model_providers.aether]')
$Result.Add("name = $CodexProviderName")
$Result.Add('base_url = ' + (ConvertTo-Json ($AetherBaseUrl.TrimEnd('/') + '/v1') -Compress))
$Result.Add('wire_api = "responses"')
$Result.Add('requires_openai_auth = false')
$Result.Add('experimental_bearer_token = ' + (ConvertTo-Json $AetherApiKey -Compress))
foreach ($Name in @($HeadersTable, $EnvHeadersTable)) {
  $HeaderLines = New-Object 'System.Collections.Generic.List[string]'
  $Actor = $null
  foreach ($Entry in $Tables[$Name]) {
    if ($CodexNativeImageGen -and $Entry.Key -eq $ActorHeader) {
      if (!$Actor -and ($Entry.Line -split '=', 2)[1].Trim() -notin @('""', "''")) { $Actor = $Entry.Line }
    } else { $HeaderLines.Add($Entry.Line) }
  }
  if ($CodexNativeImageGen -and $Name -eq $HeadersTable) {
    if (!$Actor) { $Actor = $ActorHeader + ' = "' + $ActorMarker + '"' }
    $HeaderLines.Add($Actor)
  }
  if ($HeaderLines.Count) {
    $Result.Add('')
    $Result.Add("[$Name]")
    $Result.AddRange($HeaderLines)
  }
}

if ($CodexNativeImageGen) {
  $Result.Add('')
  $Result.Add('[features]')
  foreach ($Entry in $Tables['features']) {
    if ($Entry.Key -cne 'image_generation') { $Result.Add($Entry.Line) }
  }
  $Result.Add('image_generation = true')
  $Result.Add('')
  $Result.Add('[features.code_mode]')
  $Namespaces = New-Object 'System.Collections.Generic.List[string]'
  foreach ($Entry in $Tables['features.code_mode']) {
    if ($Entry.Key -cne 'direct_only_tool_namespaces') {
      $Result.Add($Entry.Line)
      continue
    }
    $Rhs = ($Entry.Line -split '=', 2)[1].Trim()
    if (!$Rhs.StartsWith('[') -or !$Rhs.EndsWith(']')) { throw 'Expected a namespace array' }
    foreach ($Item in (Split-TomlParts $Rhs.Substring(1, $Rhs.Length - 2) ',')) {
      if ($Item.Trim() -and $Item.Trim() -cnotin @('"image_gen"', "'image_gen'")) { $Namespaces.Add($Item.Trim()) }
    }
  }
  $Namespaces.Add('"image_gen"')
  $Result.Add('direct_only_tool_namespaces = [' + ($Namespaces -join ', ') + ']')
}

$Updated = ($Result -join "`n") + "`n"
$TempPath = Join-Path $Dir ([IO.Path]::GetRandomFileName())
try {
  [IO.File]::WriteAllText($TempPath, $Updated, [Text.UTF8Encoding]::new($false))
  if (Test-Path -LiteralPath $Path) {
    $Backup = if ($CodexNativeImageGen) { Join-Path $Dir ('config.toml.bak.' + (Get-Date -Format 'yyyyMMdd-HHmmss-fffffff')) }
    [IO.File]::Replace($TempPath, $Path, $Backup)
  } else {
    [IO.File]::Move($TempPath, $Path)
  }
} finally {
  if (Test-Path -LiteralPath $TempPath) { Remove-Item -LiteralPath $TempPath }
}
