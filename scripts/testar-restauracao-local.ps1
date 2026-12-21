$ErrorActionPreference = 'Stop'
$container = 'supabase_db_InflowMarketHomologacao'
$suffix = [guid]::NewGuid().ToString('N').Substring(0,12)
$db = "inflow_sim_restore_$suffix"
$dump = "/tmp/$db.dump"
$created = $false
$state = Get-Content -Raw (Join-Path $env:TEMP 'inflow-simulacao-pdv-state.json') | ConvertFrom-Json
if ($state.loja -notmatch '^[0-9a-f-]{36}$') { throw 'Tenant inválido.' }
try {
  & docker exec $container pg_dump -U supabase_admin -d postgres -Fc -f $dump
  if ($LASTEXITCODE -ne 0) { throw 'Falha no backup.' }
  & docker exec $container createdb -U supabase_admin -T template0 $db
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao criar banco de restauração.' }
  $created = $true
  & docker exec $container pg_restore --exit-on-error --no-owner -U supabase_admin -d $db $dump
  if ($LASTEXITCODE -ne 0) { throw 'Falha na restauração.' }
  $query = "select count(*),sum(valor_total) from public.venda where tenant_id='$($state.loja)'"
  $original = & docker exec $container psql -U supabase_admin -d postgres -At -c $query
  if ($LASTEXITCODE -ne 0) { throw 'Falha na consulta original.' }
  $restored = & docker exec $container psql -U supabase_admin -d $db -At -c $query
  if ($LASTEXITCODE -ne 0 -or $original -ne $restored) { throw 'Dados restaurados divergentes.' }
  Write-Output "Original=$original Restaurado=$restored"
} finally {
  if ($created) { & docker exec $container dropdb -U supabase_admin $db }
  & docker exec $container rm -f $dump
}
