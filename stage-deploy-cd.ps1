param() {}
$ErrorActionPreference = 'Stop'
# Stage the new build for deploy: copy the 7 deploy files + launcher to deploy-cd\,
# sha256 each, compare against the v0.11.1 shas, print the delta table.
$src = '\\wsl.localhost\Ubuntu\home\skylar\PS5LM\build\app-ps5'
$stage = 'D:\AIProjects\PS5LM\deploy-cd'
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage | Out-Null
New-Item -ItemType Directory -Path "$stage\sce_sys" | Out-Null
New-Item -ItemType Directory -Path "$stage\payloads" | Out-Null
New-Item -ItemType Directory -Path "$stage\sce_module" | Out-Null

$map = @(
  @{ from = "$src\title\PPSA99575\eboot.bin";                  to = "$stage\eboot.bin" },
  @{ from = "$src\title\PPSA99575\sce_sys\param.json";         to = "$stage\sce_sys\param.json" },
  @{ from = "$src\title\PPSA99575\sce_sys\icon0.png";          to = "$stage\sce_sys\icon0.png" },
  @{ from = "$src\title\PPSA99575\sce_sys\pic0.dds";           to = "$stage\sce_sys\pic0.dds" },
  @{ from = "$src\title\PPSA99575\sce_sys\pic1.dds";           to = "$stage\sce_sys\pic1.dds" },
  @{ from = "$src\title\PPSA99575\payloads\ps5lm-ftpsrv.elf";  to = "$stage\payloads\ps5lm-ftpsrv.elf" },
  @{ from = "$src\title\PPSA99575\sce_module\libc.prx";        to = "$stage\sce_module\libc.prx" },
  @{ from = "$src\launch-PPSA99575.elf";                       to = "$stage\launch-PPSA99575.elf" }
)
$old = @{
  'eboot.bin'           = '90b77d125ae9eff2eccd1a1e9f6cddca0e4b589a7389c73f312b721934d510b6'
  'sce_sys\param.json'  = '8ff0c819e5603e18840b3d0d34b8a8e71e3b5990771793c50adcdf170ea613e7'
  'sce_sys\icon0.png'   = '5c9d1d8bd19b8c1aaf722313e6a1f119f4a3918bd1250db81d44b48b700c14f6'
  'sce_sys\pic0.dds'    = '8a3458c3ab3af3554d61322b789d353d4ecc699af268ae7e93041cf1f39ab514'
  'sce_sys\pic1.dds'    = '8a3458c3ab3af3554d61322b789d353d4ecc699af268ae7e93041cf1f39ab514'
  'payloads\ps5lm-ftpsrv.elf' = 'bb303f34f6ca34d4edf553730c93f877bf73c35480c72d3fcbee73506908c944'
  'sce_module\libc.prx' = 'e6ff45d16adf687855cc3b33b0c8a4132b6504360b221e0a34c7e99fb3ba0036'
}
foreach ($m in $map) {
  if (-not (Test-Path $m.from)) { Write-Output ("MISSING: {0}" -f $m.from); continue }
  Copy-Item $m.from $m.to
  $h = (Get-FileHash -Algorithm SHA256 $m.to).Hash.ToLowerInvariant()
  $key = $m.to.Substring($stage.Length + 1)
  $changed = if ($old.ContainsKey($key)) { if ($old[$key] -eq $h) { 'same as v0.11.1' } else { 'CHANGED' } } else { 'new file' }
  $size = (Get-Item $m.to).Length
  Write-Output ("{0,-32} {1,10} bytes  {2}  {3}" -f $key, $size, $changed, $h.Substring(0, 16))
}
Write-Output '--- staging complete: D:\AIProjects\PS5LM\deploy-cd'
