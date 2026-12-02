Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"

!define APP_NAME "AysDesk Server"
!define COMPANY_NAME "Alaca Yazilim"
!define APP_VERSION "1.0.3"
!define SERVICE_NAME "AysDeskServer"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${SERVICE_NAME}"

Name "${APP_NAME} ${APP_VERSION}"
OutFile "..\release\AysDesk-Server-Setup.exe"
InstallDir "$PROGRAMFILES64\AysDesk Server"
InstallDirRegKey HKLM "${UNINST_KEY}" "InstallLocation"
RequestExecutionLevel admin
SetCompressor /SOLID lzma

!define MUI_ICON "..\..\desktop\build\icon.ico"
!define MUI_UNICON "..\..\desktop\build\icon.ico"
!define MUI_ABORTWARNING

!define MUI_WELCOMEPAGE_TITLE "AysDesk Server Kurulum Sihirbazi"
!define MUI_WELCOMEPAGE_TEXT "AysDesk Server, kendi sunucunuzda guvenli ve bagimsiz uzak masaustu altyapisi calistirmanizi saglar.$\r$\n$\r$\nPowered by AysDesk · Alaca Yazilim"

!define MUI_FINISHPAGE_TITLE "AysDesk Server Kuruldu"
!define MUI_FINISHPAGE_TEXT "Kurulum basariyla tamamlandi. Tarayicinizda acilacak Kurulum / Yonetim Paneli uzerinden portlari ve yonetici sifresini belirleyebilirsiniz."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION "OpenAdminPanel"
!define MUI_FINISHPAGE_RUN_TEXT "AysDesk Server Kurulum / Yonetim Panelini Ac (http://localhost:8788)"

Function OpenAdminPanel
  ExecShell "open" "http://localhost:8788"
FunctionEnd

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Turkish"

Function .onInit
  ReadRegStr $0 HKLM "${UNINST_KEY}" "UninstallString"
  ${If} $0 != ""
    MessageBox MB_YESNOCANCEL|MB_ICONQUESTION \
      "AysDesk Server bu bilgisayarda zaten kurulu.$\r$\n$\r$\n[EVET] -> Onar / Guncelle (mevcut ayarlar korunur)$\r$\n[HAYIR] -> Tamamen Kaldir (Windows Servisi ve dosyalar silinir)$\r$\n[IPTAL] -> Kurulumdan cik" \
      IDYES do_repair IDNO do_uninstall
    Abort
    do_uninstall:
      ExecWait '$0'
      Abort
    do_repair:
      nsExec::ExecToLog 'sc stop ${SERVICE_NAME}'
      nsExec::ExecToLog 'taskkill /F /IM aysdesk-server.exe'
      Sleep 1200
  ${EndIf}
FunctionEnd

Section "AysDesk Server (Zorunlu)" SecCore
  SectionIn RO
  SetOutPath "$INSTDIR"

  ; Varsa onceki calisan ornegi durdur
  nsExec::ExecToLog 'sc stop ${SERVICE_NAME}'
  nsExec::ExecToLog 'taskkill /F /IM aysdesk-server.exe'
  Sleep 800

  File "..\release\aysdesk-server.exe"
  File "..\release\AysDeskServiceHost.exe"
  File "..\..\desktop\build\icon.ico"

  WriteUninstaller "$INSTDIR\uninstall.exe"

  ; Denetim Masasi -> Programlar ve Ozellikler kaydi
  WriteRegStr HKLM "${UNINST_KEY}" "DisplayName" "${APP_NAME} (${COMPANY_NAME})"
  WriteRegStr HKLM "${UNINST_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKLM "${UNINST_KEY}" "Publisher" "${COMPANY_NAME}"
  WriteRegStr HKLM "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKLM "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINST_KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKLM "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINST_KEY}" "NoRepair" 0

  ; Baslat Menusu kisayollari
  CreateDirectory "$SMPROGRAMS\AysDesk Server"
  CreateShortCut "$SMPROGRAMS\AysDesk Server\AysDesk Server Baslat.lnk" "$INSTDIR\aysdesk-server.exe" "" "$INSTDIR\icon.ico"
  CreateShortCut "$SMPROGRAMS\AysDesk Server\AysDesk Server Kaldir.lnk" "$INSTDIR\uninstall.exe" "" "$INSTDIR\icon.ico"
SectionEnd

Section "Windows Servisi Olarak Kur (Otomatik Baslat)" SecService
  nsExec::ExecToLog 'sc delete ${SERVICE_NAME}'
  Sleep 500
  nsExec::ExecToLog 'sc create ${SERVICE_NAME} binPath= "\"$INSTDIR\AysDeskServiceHost.exe\"" start= auto DisplayName= "AysDesk Server (Alaca Yazilim)"'
  nsExec::ExecToLog 'sc description ${SERVICE_NAME} "AysDesk acik kaynak uzak masaustu signaling ve yonetim sunucusu (Alaca Yazilim)."'
  nsExec::ExecToLog 'sc start ${SERVICE_NAME}'
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecCore} "AysDesk Server ana dosyalari, Denetim Masasi kaldirma kaydi ve Baslat Menusu kisayollari."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecService} "AysDeskServer Windows servisini kurar. Sunucu yeniden baslasa bile arka planda otomatik calisir."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  ; Once servisi ve surecleri tamamen durdur + sil
  nsExec::ExecToLog 'sc stop ${SERVICE_NAME}'
  Sleep 1000
  nsExec::ExecToLog 'sc delete ${SERVICE_NAME}'
  nsExec::ExecToLog 'taskkill /F /IM aysdesk-server.exe'
  nsExec::ExecToLog 'taskkill /F /IM AysDeskServiceHost.exe'
  Sleep 800

  Delete "$INSTDIR\aysdesk-server.exe"
  Delete "$INSTDIR\AysDeskServiceHost.exe"
  Delete "$INSTDIR\icon.ico"
  Delete "$INSTDIR\uninstall.exe"
  RMDir /r "$INSTDIR\data"
  RMDir "$INSTDIR"

  Delete "$SMPROGRAMS\AysDesk Server\AysDesk Server Baslat.lnk"
  Delete "$SMPROGRAMS\AysDesk Server\AysDesk Server Kaldir.lnk"
  RMDir "$SMPROGRAMS\AysDesk Server"

  DeleteRegKey HKLM "${UNINST_KEY}"
SectionEnd
