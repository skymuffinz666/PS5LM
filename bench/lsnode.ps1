
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ForEach-Object {
  $cmd = if ($_.CommandLine) { $_.CommandLine.Substring(0, [Math]::Min(90, $_.CommandLine.Length)) } else { '' }
  "{0}  {1}  {2}" -f $_.ProcessId, $_.CreationDate, $cmd
}
