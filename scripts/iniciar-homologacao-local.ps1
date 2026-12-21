param(
  [string]$Pasta = (Join-Path $env:TEMP 'inflow-homologacao-20261221')
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$cli = Join-Path $root 'node_modules/.bin/supabase.cmd'
$target = [System.IO.Path]::GetFullPath($Pasta)
if (Test-Path $target) { throw 'A pasta já existe e não será sobrescrita.' }
& docker info --format '{{.ServerVersion}}' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Docker indisponível.' }
$containers = & docker ps -a --format '{{.Names}}' | Where-Object { $_ -like '*InflowMarketHomologacao*' }
$volumes = & docker volume ls --format '{{.Name}}' | Where-Object { $_ -like '*InflowMarketHomologacao*' }
if ($containers -or $volumes) { throw 'Já existe uma instância local com esse identificador.' }

New-Item -ItemType Directory -Path (Join-Path $target 'supabase') -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $root 'supabase/migrations') -Destination (Join-Path $target 'supabase/migrations') -Recurse
Copy-Item -LiteralPath (Join-Path $root 'supabase/tests') -Destination (Join-Path $target 'supabase/tests') -Recurse
$config = (Get-Content -Raw (Join-Path $root 'supabase/config.toml')).
  Replace('project_id = "InflowMarket"','project_id = "InflowMarketHomologacao"') -replace '543(\d\d)', '553$1'
Set-Content -Encoding utf8 -LiteralPath (Join-Path $target 'supabase/config.toml') -Value $config
Set-Content -Encoding utf8 -LiteralPath (Join-Path $target 'supabase/seed.sql') -Value '-- Instância isolada.'

# A saída do CLI contém chaves locais. Não a imprimir nem gravar em logs.
$output = & $cli --workdir $target start --exclude studio,realtime,storage-api,imgproxy,edge-runtime,logflare,vector,supavisor,mailpit 2>&1
if ($LASTEXITCODE -ne 0) { throw 'Falha ao iniciar a instância local isolada. Verifique o estado do Docker e do CLI.' }
Write-Output "Instância local iniciada em $target"
