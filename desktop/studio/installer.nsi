; desktop/studio/installer.nsi — the Score Studio Windows installer (NSIS 3).
;
; Built by desktop/studio/build-installer.mjs, which stages the files and passes
; every value below with -D; do not run makensis on this file by hand.
;
; Installs per user (no administrator prompt) into
; %LOCALAPPDATA%\Programs\Score Studio. /S installs silently, /D=<dir> picks the folder;
; the folder always ends in the product name, so a chosen parent such as D:\Tools is
; never the install folder itself. The installer logs every file and folder it creates,
; and the uninstaller removes only those, then the folder if it is empty. It asks before
; it removes the workspace in %APPDATA%\ScoreStudio, which holds the user's edits.

!macro Need NAME
  !ifndef ${NAME}
    !error "${NAME} is not defined — build with: node desktop/studio/build-installer.mjs"
  !endif
!macroend
!insertmacro Need APP_NAME
!insertmacro Need APP_ID
!insertmacro Need APP_EXE
!insertmacro Need PUBLISHER
!insertmacro Need VERSION
!insertmacro Need CHANNEL
!insertmacro Need APP_DIR
!insertmacro Need OUTFILE
!insertmacro Need INSTALL_ROOT
!insertmacro Need USER_DATA_FOLDER
!insertmacro Need UNINSTALLER_NAME
!insertmacro Need SIZE_KB
!insertmacro Need INSTALL_LOG
!insertmacro Need INSTALLER_FILES

Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
RequestExecutionLevel user
AllowSkipFiles off

!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}"

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "${INSTALLER_FILES}"

Name "${APP_NAME}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\${INSTALL_ROOT}\${APP_NAME}"
InstallDirRegKey HKCU "${UNINST_KEY}" "InstallLocation"
BrandingText "${APP_NAME} ${VERSION}"

VIProductVersion "${VERSION}"
VIAddVersionKey "ProductName" "${APP_NAME}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "FileDescription" "${APP_NAME} installer"
VIAddVersionKey "CompanyName" "${PUBLISHER}"

!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"

!insertmacro MUI_PAGE_COMPONENTS
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE DirectoryLeave
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; A running copy locks its files, so it is closed before files are written or removed.
!macro CloseRunningApp
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM ${APP_EXE}'
  Pop $0
  Sleep 1000
!macroend

; A chosen folder gets the product folder appended, so the uninstaller never owns a
; folder the user already had (D:\Tools becomes D:\Tools\Score Studio).
!macro EnsureProductFolder
  StrCpy $R2 $INSTDIR 1 -1
  ${If} $R2 == "\"
    StrCpy $INSTDIR $INSTDIR -1
  ${EndIf}
  StrLen $R3 "\${APP_NAME}"
  StrCpy $R2 $INSTDIR "" -$R3
  ${If} $R2 != "\${APP_NAME}"
    StrCpy $INSTDIR "$INSTDIR\${APP_NAME}"
  ${EndIf}
!macroend

Function DirectoryLeave
  !insertmacro EnsureProductFolder
FunctionEnd

; Removes what the install log lists (files, then folders deepest first), never more.
!macro RemoveLoggedFiles
  ClearErrors
  FileOpen $R0 "$INSTDIR\${INSTALL_LOG}" r
  ${IfNot} ${Errors}
    ${Do}
      ClearErrors
      FileRead $R0 $R1
      ${If} ${Errors}
        ${Break}
      ${EndIf}
      StrCpy $R1 $R1 -2
      StrCpy $R2 $R1 1
      StrCpy $R3 $R1 "" 2
      ${If} $R3 != ""
        ${If} $R2 == "F"
          Delete "$INSTDIR\$R3"
        ${ElseIf} $R2 == "D"
          RMDir "$INSTDIR\$R3"
        ${EndIf}
      ${EndIf}
    ${Loop}
    FileClose $R0
  ${EndIf}
  Delete "$INSTDIR\${INSTALL_LOG}"
  Delete "$INSTDIR\${UNINSTALLER_NAME}"
  RMDir "$INSTDIR"
!macroend

Section "${APP_NAME}" SecApp
  SectionIn RO
  !insertmacro CloseRunningApp
  !insertmacro EnsureProductFolder

  ; An earlier install of this app in this folder is replaced by removing what it
  ; logged; anything else in the folder is left alone.
  ReadRegStr $0 HKCU "${UNINST_KEY}" "InstallLocation"
  ${If} $0 == $INSTDIR
    !insertmacro RemoveLoggedFiles
  ${EndIf}

  SetOutPath "$INSTDIR"
  FileOpen $9 "$INSTDIR\${INSTALL_LOG}" w
  !insertmacro InstallTree
  FileClose $9
  WriteUninstaller "$INSTDIR\${UNINSTALLER_NAME}"

  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}"
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\Uninstall ${APP_NAME}.lnk" "$INSTDIR\${UNINSTALLER_NAME}"

  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "${UNINST_KEY}" "Channel" "${CHANNEL}"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\${UNINSTALLER_NAME}"'
  WriteRegStr HKCU "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\${UNINSTALLER_NAME}" /S'
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" ${SIZE_KB}
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
SectionEnd

Section /o "Desktop shortcut" SecDesktop
  CreateShortCut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}"
SectionEnd

Section "Uninstall"
  !insertmacro CloseRunningApp

  !insertmacro RemoveLoggedFiles

  Delete "$DESKTOP\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\Uninstall ${APP_NAME}.lnk"
  RMDir "$SMPROGRAMS\${APP_NAME}"
  DeleteRegKey HKCU "${UNINST_KEY}"

  ; The workspace holds the user's edits: kept unless they say otherwise (silent keeps it).
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Also delete your Score Studio workspace and settings (your edits)?" /SD IDNO IDNO keepWorkspace
    RMDir /r "$APPDATA\${USER_DATA_FOLDER}"
  keepWorkspace:
SectionEnd
