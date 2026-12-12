Get-ChildItem D:\AIProjects\PS5LM\deploy-162\*.bin | ForEach-Object {
  $h = (Get-FileHash -Algorithm SHA256 $_.FullName).Hash.ToLowerInvariant()
  '{0}  {1}  {2}' -f $_.Name, $_.Length, $h.Substring(0,16)
}
$rb = 'D:\AIProjects\PS5LM\deploy-lever6\eboot-prod-680d46f2.bin'
if (Test-Path $rb) { $rh=(Get-FileHash -Algorithm SHA256 $rb).Hash.ToLowerInvariant(); 'rollback 680d46f2: ' + $rh.Substring(0,16) } else { 'rollback MISSING' }
