Add-Type -AssemblyName System.Drawing
$bmp = New-Object System.Drawing.Bitmap 128, 64
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.Color]::Red)
$g.FillRectangle([System.Drawing.Brushes]::Green, 64, 0, 64, 64)
$g.Dispose()
$bmp.Save('D:\AIProjects\PS5LM\test-vision.png', [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output ("png written: " + (Get-Item 'D:\AIProjects\PS5LM\test-vision.png').Length + " bytes")
