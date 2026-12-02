Unicode true
Name "AysDesk Server Setup"
OutFile "..\release\AysDesk-Server-Setup.exe"
Icon "..\..\desktop\build\icon.ico"
RequestExecutionLevel admin
SilentInstall silent
SetCompressor /SOLID lzma

Section ""
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File "..\release\AysDeskSetupUI.exe"
  File "..\release\aysdesk-server.exe"
  File "..\release\AysDeskServiceHost.exe"
  File "..\..\desktop\build\icon.ico"
  ExecWait '"$PLUGINSDIR\AysDeskSetupUI.exe" "$PLUGINSDIR"'
SectionEnd
