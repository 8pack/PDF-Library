# Puts one Personal PDF Library shortcut on the desktop. Nothing is set to start with Windows.
$root = Split-Path -Parent $PSScriptRoot
$link = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Personal PDF Library.lnk'
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$s.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
$s.Arguments = '"' + (Join-Path $root 'Personal PDF Library.vbs') + '"'
$s.WorkingDirectory = $root
$s.IconLocation = (Join-Path $root 'public\icon.ico') + ',0'
$s.Description = 'Your PDF manuals'
$s.Save()
Write-Output "Created $link"
